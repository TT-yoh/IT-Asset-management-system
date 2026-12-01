import React, { useMemo } from 'react';
import { Organization, Asset, MaintenanceRecord, BudgetAllocation, User } from '../types';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart as RPieChart, Pie, Cell,
  AreaChart, Area, CartesianGrid, Legend
} from 'recharts';
import { DollarSign, AlertCircle, Layers, CheckCircle2, ArrowRight, Wrench, ShieldAlert, PackageOpen } from 'lucide-react';
import { calculateStraightLineDepreciation } from '../../shared/finance';
import { NOT_WORKING_STATUSES, RETIRED_STATUSES } from '../lib/asset-status';

interface DashboardProps {
  currentOrg: Organization;
  assets: Asset[];
  maintenances: MaintenanceRecord[];
  budgets: BudgetAllocation[];
  currentUser: User | null;
  /** Opens the asset list with a status filter, optionally limited to one branch. */
  onNavigateToAssets?: (status: string, branchId?: string) => void;
  /** True until the first data load finishes; avoids showing $0 / 0 units as if real. */
  isLoading?: boolean;
}

const TOOLTIP_STYLE = { backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px', color: '#fff' };
const COLORS = ['#10b981', '#38bdf8', '#a78bfa', '#f59e0b', '#f472b6', '#94a3b8'];
const DAY_MS = 24 * 60 * 60 * 1000;
const WARRANTY_WINDOW_DAYS = 90;
const FORECAST_YEARS = 4;

const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
const shortMoney = (n: number) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(0)}k` : `$${Math.round(n)}`);

export const Dashboard3D: React.FC<DashboardProps> = ({
  currentOrg,
  assets,
  maintenances,
  onNavigateToAssets,
  isLoading = false
}) => {
  const go = (status: string, branchId?: string) => onNavigateToAssets?.(status, branchId);

  const stats = useMemo(() => {
    const orgAssets = assets.filter(a => a.orgId === currentOrg.id);
    const inService = orgAssets.filter(a => !RETIRED_STATUSES.includes(a.status));
    const value = (a: Asset) => a.currentValue ?? a.purchaseCost ?? 0;

    const totalValue = inService.reduce((acc, a) => acc + value(a), 0);
    const totalPurchase = inService.reduce((acc, a) => acc + (a.purchaseCost ?? 0), 0);
    const activeCount = inService.filter(a => a.status === 'ACTIVE').length;
    const notWorkingCount = inService.filter(a => NOT_WORKING_STATUSES.includes(a.status)).length;
    const retiredCount = orgAssets.length - inService.length;
    const assignedCount = inService.filter(a => a.assignedToUserId || a.assignedToUserName).length;
    const spareCount = inService.filter(a => a.status === 'ACTIVE' && !a.assignedToUserId && !a.assignedToUserName).length;

    // Devices per branch, split by status. Full branch names; the chart is horizontal so they fit.
    const branches = new Map<string, { branchId: string; branch: string; working: number; notWorking: number; retired: number; value: number }>();
    orgAssets.forEach(a => {
      const key = a.branchId || 'none';
      const row = branches.get(key) ?? { branchId: a.branchId || '', branch: a.branchName || 'No branch', working: 0, notWorking: 0, retired: 0, value: 0 };
      if (RETIRED_STATUSES.includes(a.status)) row.retired += 1;
      else {
        if (NOT_WORKING_STATUSES.includes(a.status)) row.notWorking += 1;
        else row.working += 1;
        row.value += value(a);
      }
      branches.set(key, row);
    });
    const branchData = [...branches.values()].sort((x, y) => (y.working + y.notWorking) - (x.working + x.notWorking));

    const categoryMap = new Map<string, number>();
    inService.forEach(a => {
      const cat = a.categoryName || 'General';
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
    });
    const pieData = [...categoryMap.entries()].map(([name, v]) => ({ name, value: v })).sort((x, y) => y.value - x.value);

    // Book value forecast from each device's own purchase date and cost, using the same
    // straight-line method as the asset detail view (3-year life, 10% residual value).
    const now = new Date();
    const costed = inService.filter(a => (a.purchaseCost ?? 0) > 0);
    const forecastData = Array.from({ length: FORECAST_YEARS + 1 }, (_, k) => {
      const asOfDate = new Date(now.getFullYear() + k, now.getMonth(), now.getDate());
      const bookValue = costed.reduce(
        (acc, a) => acc + calculateStraightLineDepreciation(a.purchaseCost, a.purchaseDate, { asOfDate }).bookValue,
        0
      );
      return { label: k === 0 ? 'Today' : String(asOfDate.getFullYear()), bookValue: Math.round(bookValue) };
    });
    const uncostedCount = inService.length - costed.length;

    const openRepairs = maintenances.filter(m => m.status === 'PENDING' || m.status === 'IN_PROGRESS');

    const in90 = now.getTime() + WARRANTY_WINDOW_DAYS * DAY_MS;
    const warrantyEnding = inService
      .map(a => ({ a, t: a.warrantyExpiry ? new Date(a.warrantyExpiry).getTime() : NaN }))
      .filter(x => !isNaN(x.t) && x.t >= now.getTime() && x.t <= in90)
      .sort((x, y) => x.t - y.t);
    const warrantyExpiredCount = inService.filter(a => {
      const t = a.warrantyExpiry ? new Date(a.warrantyExpiry).getTime() : NaN;
      return !isNaN(t) && t < now.getTime();
    }).length;

    return {
      orgAssets, inService, totalValue, totalPurchase, activeCount, notWorkingCount, retiredCount,
      assignedCount, spareCount, branchData, pieData, forecastData, uncostedCount,
      openRepairs, warrantyEnding, warrantyExpiredCount
    };
  }, [assets, maintenances, currentOrg.id]);

  if (isLoading && stats.orgAssets.length === 0) {
    return (
      <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto" aria-busy="true">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">IT Asset Dashboard</h2>
          <p className="text-xs text-slate-400 mt-1">Loading your organization's inventory…</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {['Fleet Value', 'Working', 'Not Working', 'Assigned to Staff'].map(label => (
            <div key={label} className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
              <div className="text-slate-400 text-xs font-medium">{label}</div>
              <div className="h-7 w-24 mt-3 rounded-lg bg-slate-800 animate-pulse" />
              <div className="h-3 w-32 mt-3 rounded bg-slate-800/70 animate-pulse" />
            </div>
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse" />
      </div>
    );
  }

  const {
    inService, totalValue, totalPurchase, activeCount, notWorkingCount, retiredCount, assignedCount,
    spareCount, branchData, pieData, forecastData, uncostedCount, openRepairs, warrantyEnding, warrantyExpiredCount
  } = stats;
  const assignedPct = Math.round((assignedCount / (inService.length || 1)) * 100);
  const branchChartHeight = Math.max(220, branchData.length * 38 + 40);
  const longestBranch = branchData.reduce((m, b) => Math.max(m, b.branch.length), 0);
  const branchAxisWidth = Math.min(200, Math.max(80, longestBranch * 6.5));

  const onBranchBarClick = (status: string) => (entry: any) => {
    const branchId = entry?.payload?.branchId ?? entry?.branchId;
    go(status, branchId || undefined);
  };

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">IT Asset Dashboard</h2>
          <p className="text-xs text-slate-400 mt-1">
            Inventory overview for <strong className="text-emerald-400 font-semibold">{currentOrg.name}</strong>.
            {retiredCount > 0 && <> Figures exclude {retiredCount} retired, sold or disposed device{retiredCount === 1 ? '' : 's'}.</>}
          </p>
        </div>
        {onNavigateToAssets && (
          <button
            onClick={() => go('ALL')}
            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition flex items-center gap-1.5 self-start sm:self-auto"
          >
            <span>View Full Inventory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Fleet Value (book)</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400"><DollarSign className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className="mt-2 text-[11px] text-slate-400">Original cost {money(totalPurchase)}</div>
        </div>

        <button
          type="button"
          onClick={() => go('ACTIVE')}
          className="text-left bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl hover:border-emerald-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Working</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400"><CheckCircle2 className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">{activeCount} <span className="text-sm font-normal text-slate-400">/ {inService.length} in service</span></div>
          <div className="text-[11px] text-emerald-400 mt-2">Status Active · click to list</div>
        </button>

        <button
          type="button"
          onClick={() => go('NON_WORKING')}
          className="text-left bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl hover:border-rose-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Not Working</span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-400"><AlertCircle className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">{notWorkingCount} <span className="text-sm font-normal text-slate-400">units</span></div>
          <div className="text-[11px] text-rose-400 mt-2">In repair or damaged · click to list</div>
        </button>

        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Assigned to Staff</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400"><Layers className="w-4 h-4" /></div>
          </div>
          <div className="text-2xl font-bold text-white mt-2">{assignedPct}% <span className="text-sm font-normal text-slate-400">({assignedCount})</span></div>
          <div className="text-[11px] text-indigo-400 mt-2">{spareCount} working device{spareCount === 1 ? '' : 's'} with nobody assigned</div>
        </div>
      </div>

      {/* Devices by branch + categories */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-2xl">
          <div className="mb-3 border-b border-slate-800 pb-3">
            <span className="text-xs font-bold text-white uppercase tracking-wider">Devices by Branch</span>
            <p className="text-[11px] text-slate-400 mt-0.5">Click a bar to open that branch's devices with the same status.</p>
          </div>
          {branchData.length === 0 ? (
            <p className="text-sm text-slate-500 py-16 text-center">No devices recorded yet.</p>
          ) : (
            <div style={{ height: branchChartHeight }} className="w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchData} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" stroke="#64748b" fontSize={10} allowDecimals={false} />
                  <YAxis type="category" dataKey="branch" stroke="#94a3b8" fontSize={11} width={branchAxisWidth} interval={0} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                    formatter={(v: any, name: any) => [`${v} device${Number(v) === 1 ? '' : 's'}`, name]}
                    labelFormatter={(label: any, payload: any) => {
                      const row = payload?.[0]?.payload;
                      return row ? `${label} · book value ${money(row.value)}` : label;
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="working" name="Working" stackId="s" fill="#10b981" cursor="pointer" onClick={onBranchBarClick('ACTIVE')} />
                  <Bar dataKey="notWorking" name="Not working" stackId="s" fill="#f43f5e" cursor="pointer" onClick={onBranchBarClick('NON_WORKING')} />
                  <Bar dataKey="retired" name="Retired / sold" stackId="s" fill="#475569" radius={[0, 4, 4, 0]} cursor="pointer" onClick={onBranchBarClick('RETIRED')} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-2xl flex flex-col">
          <div className="flex items-center space-x-2 mb-4">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold text-white uppercase tracking-wider">Device Categories</span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RPieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={3} dataKey="value">
                  {pieData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </RPieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 mt-3 pt-3 border-t border-slate-800">
            {pieData.map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg">
                <div className="flex items-center space-x-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                  <span className="truncate text-slate-300 font-medium text-[11px]" title={item.name}>{item.name}</span>
                </div>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0 ml-2">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Forecast + attention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-2xl">
          <div className="mb-3">
            <span className="text-xs font-bold text-white uppercase tracking-wider">Book Value Forecast</span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              From each device's purchase date and cost, straight-line over 3 years with 10% residual value.
              {uncostedCount > 0 && <> {uncostedCount} device{uncostedCount === 1 ? ' has' : 's have'} no cost recorded and {uncostedCount === 1 ? 'is' : 'are'} left out.</>}
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={forecastData}>
                <defs>
                  <linearGradient id="colorVal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} tickFormatter={(v) => shortMoney(Number(v) || 0)} />
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => [money(Number(v) || 0), 'Book value']} />
                <Area type="monotone" dataKey="bookValue" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorVal)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-2xl">
          <span className="text-xs font-bold text-white uppercase tracking-wider">Needs Attention</span>
          <div className="grid grid-cols-3 gap-3 mt-3">
            <button type="button" onClick={() => go('NON_WORKING')} className="text-left bg-slate-950/60 border border-slate-800 hover:border-rose-500/40 rounded-xl p-3 transition-colors">
              <Wrench className="w-4 h-4 text-amber-400" />
              <div className="text-xl font-bold text-white mt-1">{openRepairs.length}</div>
              <div className="text-[11px] text-slate-400">Open repair jobs</div>
            </button>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <ShieldAlert className="w-4 h-4 text-sky-400" />
              <div className="text-xl font-bold text-white mt-1">{warrantyEnding.length}</div>
              <div className="text-[11px] text-slate-400">Warranty ends in {WARRANTY_WINDOW_DAYS} days</div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <PackageOpen className="w-4 h-4 text-slate-400" />
              <div className="text-xl font-bold text-white mt-1">{warrantyExpiredCount}</div>
              <div className="text-[11px] text-slate-400">Out of warranty, still in service</div>
            </div>
          </div>
          <div className="mt-4">
            <div className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider mb-2">Warranties ending soon</div>
            {warrantyEnding.length === 0 ? (
              <p className="text-xs text-slate-500">None in the next {WARRANTY_WINDOW_DAYS} days.</p>
            ) : (
              <ul className="divide-y divide-slate-800">
                {warrantyEnding.slice(0, 6).map(({ a, t }) => (
                  <li key={a.id} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="min-w-0 truncate text-slate-300">
                      <span className="font-mono text-slate-500 mr-2">{a.assetCode}</span>{a.name}
                    </span>
                    <span className="shrink-0 ml-3 text-sky-300 font-mono">{new Date(t).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
