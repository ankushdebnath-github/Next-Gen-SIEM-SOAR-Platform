import {
  Component, OnInit, OnDestroy, ChangeDetectionStrategy,
  ChangeDetectorRef, TrackByFunction, Output, EventEmitter,
} from '@angular/core';
import { CommonModule }       from '@angular/common';
import { Subscription }       from 'rxjs';
import { SocketService }      from '../../services/socket.service';
import { ThreatEvent }        from '../../models/threat-event.model';
import { severityBadgeClass } from '../../utils/severity.utils';

const MAX_ROWS         = 200;
const NEW_ROW_CLASS_MS = 1300;

@Component({
  selector:        'app-triage-queue',
  standalone:      true,
  imports:         [CommonModule],
  templateUrl:     './triage-queue.component.html',
  styleUrls:       ['./triage-queue.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TriageQueueComponent implements OnInit, OnDestroy {

  threats:      ThreatEvent[] = [];
  newRowIds     = new Set<string>();
  activeFilter  = '';
  counts        = { Low: 0, Medium: 0, High: 0, Critical: 0, Total: 0 };
  selectedId:   string | null = null;

  /** IP → risk_level cache from OSINT results */
  ipReputations = new Map<string, string>();

  /** Cached filtered list — recomputed only when activeFilter changes. */
  private _filteredCache: ThreatEvent[] = [];
  private _lastFilter = '';

  /** Free-text search (IP, country or attack type). Empty = no search. */
  searchTerm = '';

  /** When true, new events are held back so the table stays still to read. */
  paused = false;
  /** Events that arrived while paused, newest last. */
  private pausedBuffer: ThreatEvent[] = [];

  /** Live events waiting for the next animation frame (see queueLive). */
  private pendingLive: ThreatEvent[] = [];
  private flushHandle: number | null = null;

  /** Ids currently in the table — stops duplicates after a socket reconnect. */
  private knownIds = new Set<string>();

  /** Formatted time per row id, so the template does not build a Date and
   *  call toLocaleTimeString for all 200 rows on every refresh. */
  private timeCache = new Map<string, string>();

  @Output() rowClick = new EventEmitter<ThreatEvent>();

  readonly severityBadgeClass = severityBadgeClass;
  readonly trackById: TrackByFunction<ThreatEvent> = (_, item) => item.id;

  // Pre-allocated row class map for each row to avoid creating new objects
  private rowClassCache = new Map<string, Record<string, boolean>>();

  private sub = new Subscription();

  constructor(
    private socketService: SocketService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    // Hydrate on connect
    this.sub.add(
      this.socketService.onHistory().subscribe(({ data }) => {
        // History arrives newest-first; add oldest-first so the newest ends
        // up on top. Rows already in the table (reconnect) are skipped.
        for (let i = data.length - 1; i >= 0; i--) this.addRow(data[i], false, false);
        this._refreshFilter();
        this.cdr.markForCheck();
      })
    );

    // Live stream
    this.sub.add(
      this.socketService.onLiveThreat().subscribe((e) => this.queueLive(e))
    );

    // Cache OSINT reputation results for badge display
    this.sub.add(
      this.socketService.onOsintResult().subscribe((result) => {
        if (result.intel?.risk_level) {
          this.ipReputations.set(result.source_ip, result.intel.risk_level);
          this.cdr.markForCheck();
        }
      })
    );

    // SOAR: when a Block-IP playbook fires, remove every row whose
    // source_ip matches the mitigated IP from the triage queue instantly.
    this.sub.add(
      this.socketService.onThreatMitigated().subscribe((evt) => {
        const idSet = new Set(evt.mitigated_ids.map(String));
        const before = this.threats.length;

        this.threats = this.threats.filter((t) => {
          const isTargeted = t.source_ip === evt.ip || idSet.has(String(t.id));
          if (isTargeted) {
            if (t.severity in this.counts) {
              (this.counts as Record<string, number>)[t.severity]--;
              this.counts.Total--;
            }
            this.rowClassCache.delete(t.id);  // Clear stale cache
            this.timeCache.delete(t.id);
            this.knownIds.delete(String(t.id));
          }
          return !isTargeted;
        });

        // Also drop held-back events from the blocked IP.
        this.pausedBuffer = this.pausedBuffer.filter(
          (t) => !(t.source_ip === evt.ip || idSet.has(String(t.id)))
        );

        const removed = before - this.threats.length;
        if (removed > 0) {
          console.log(`[TriageQueue] Removed ${removed} mitigated row(s) for IP ${evt.ip}`);
          if (this.selectedId && idSet.has(this.selectedId)) {
            this.selectedId = null;
          }
          this._refreshFilter();
          this.cdr.markForCheck();
        }
      })
    );
  }

  // ── Row management ─────────────────────────────────────────────────────

  /**
   * Live events are collected and added once per animation frame. At the
   * default rate this is one row per frame at most; if the backend interval is
   * lowered (or a burst arrives after a reconnect) many rows are added with a
   * single table refresh instead of one refresh per event.
   */
  private queueLive(evt: ThreatEvent): void {
    if (this.paused) {
      this.pausedBuffer.push(evt);
      if (this.pausedBuffer.length > MAX_ROWS) this.pausedBuffer.shift();
      this.cdr.markForCheck();   // update the "N new" counter on the button
      return;
    }
    this.pendingLive.push(evt);
    // Animation frames do not run in a background tab, so flush directly
    // there — otherwise the waiting list would grow until the tab is shown.
    if (typeof document !== 'undefined' && document.hidden) {
      if (this.flushHandle !== null) {
        cancelAnimationFrame(this.flushHandle);
        this.flushHandle = null;
      }
      this.flushLive();
      return;
    }
    if (this.flushHandle === null) {
      this.flushHandle = requestAnimationFrame(() => this.flushLive());
    }
  }

  private flushLive(): void {
    this.flushHandle = null;
    const batch = this.pendingLive;
    this.pendingLive = [];
    if (batch.length === 0) return;
    batch.forEach((e) => this.addRow(e, true, false));
    this._refreshFilter();
    this.cdr.markForCheck();
  }

  /** Number of events waiting while the feed is paused. */
  get pausedCount(): number {
    return this.pausedBuffer.length;
  }

  /** Pause / resume the live feed. Resuming adds everything that was held. */
  togglePause(): void {
    this.paused = !this.paused;
    if (!this.paused) {
      const held = this.pausedBuffer;
      this.pausedBuffer = [];
      held.forEach((e) => this.addRow(e, false, false));
      this._refreshFilter();
    }
    this.cdr.markForCheck();
  }

  /** Called by the search box. */
  setSearch(term: string): void {
    this.searchTerm = (term || '').trim().toLowerCase();
    this._refreshFilter();
    this.cdr.markForCheck();
  }

  /** Cached "HH:MM:SS" for a row (see timeCache). */
  timeOf(evt: ThreatEvent): string {
    let t = this.timeCache.get(evt.id);
    if (t === undefined) {
      t = this.formatTime(evt.timestamp);
      this.timeCache.set(evt.id, t);
    }
    return t;
  }

  private addRow(evt: ThreatEvent, animate: boolean, refresh = true): void {
    const key = evt.id ? String(evt.id) : '';
    if (key) {
      if (this.knownIds.has(key)) return;   // already shown (socket reconnect)
      this.knownIds.add(key);
    }
    this.threats.unshift(evt);
    this.counts.Total++;
    if (evt.severity in this.counts) {
      (this.counts as Record<string, number>)[evt.severity]++;
    }
    if (this.threats.length > MAX_ROWS) {
      const removed = this.threats.splice(MAX_ROWS);
      removed.forEach((r) => {
        if (r.severity in this.counts) {
          (this.counts as Record<string, number>)[r.severity]--;
          this.counts.Total--;
        }
        this.rowClassCache.delete(r.id);  // Clear stale row class cache
        this.timeCache.delete(r.id);
        this.knownIds.delete(String(r.id));
      });
    }
    if (animate && evt.id) {
      this.newRowIds.add(evt.id);
      setTimeout(() => {
        this.newRowIds.delete(evt.id);
        this.cdr.markForCheck();
      }, NEW_ROW_CLASS_MS);
    }
    if (refresh) this._refreshFilter();  // Rebuild filter cache
  }

  // ── Selection ──────────────────────────────────────────────────────────

  selectRow(evt: ThreatEvent): void {
    this.selectedId = evt.id;
    this.rowClick.emit(evt);
    this.cdr.markForCheck();
  }

  // ── Filtering ──────────────────────────────────────────────────────────

  setFilter(s: string): void {
    this.activeFilter = this.activeFilter === s ? '' : s;
    this._refreshFilter();
    this.cdr.markForCheck();
  }

  /** Returns the cached filtered list — O(1) during CD cycles. */
  get filteredThreats(): ThreatEvent[] {
    return this._filteredCache;
  }

  /** Rebuild the filtered cache. Call whenever threats[] or activeFilter changes. */
  private _refreshFilter(): void {
    const sev = this.activeFilter;
    const q   = this.searchTerm;
    if (!sev && !q) {
      // slice(): a new array reference so the table always sees the change.
      this._filteredCache = this.threats.slice();
      return;
    }
    this._filteredCache = this.threats.filter((t) => {
      if (sev && t.severity !== sev) return false;
      if (!q) return true;
      return (
        t.source_ip.includes(q) ||
        t.target_ip.includes(q) ||
        t.source_country.toLowerCase().includes(q) ||
        t.target_country.toLowerCase().includes(q) ||
        t.attack_type.toLowerCase().includes(q)
      );
    });
  }

  rowClass(evt: ThreatEvent): Record<string, boolean> {
    // Build once per row; invalidate when newRowIds or selectedId changes
    let cls = this.rowClassCache.get(evt.id);
    if (!cls) {
      cls = { [`row-${evt.severity.toLowerCase()}`]: true, 'row-new': false, 'row-selected': false };
      this.rowClassCache.set(evt.id, cls);
    }
    cls['row-new']      = this.newRowIds.has(evt.id);
    cls['row-selected'] = this.selectedId === evt.id;
    return cls;
  }

  getCount(sev: string): number {
    return (this.counts as Record<string, number>)[sev] ?? 0;
  }

  formatTime(iso: string): string {
    return new Date(iso).toLocaleTimeString('en-GB', { hour12: false });
  }

  /** Returns CSS class for the reputation dot next to each source IP. */
  reputationDotClass(ip: string): string {
    const level = this.ipReputations.get(ip);
    if (!level) return 'rep-dot rep-unknown';
    const l = level.toLowerCase();
    if (l === 'critical' || l === 'high') return 'rep-dot rep-danger';
    if (l === 'medium')                   return 'rep-dot rep-warn';
    if (l === 'low' || l === 'none')      return 'rep-dot rep-safe';
    return 'rep-dot rep-unknown';
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    if (this.flushHandle !== null) cancelAnimationFrame(this.flushHandle);
  }
}
