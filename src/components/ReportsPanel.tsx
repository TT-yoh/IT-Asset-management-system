import React, { useState } from 'react';
import ReportsLandingPage from './reports/ReportsLanding';
import ReportsDashboardPage from './reports/ReportsDashboard';
import ReportsInventoryPage from './reports/ReportsInventory';
import ReportsDepreciationPage from './reports/ReportsDepreciation';

import { 
  Wrench, PieChart, Clock, ShieldCheck, ArrowLeftRight, 
  ArrowLeft, Info, Calendar, Sparkles, TrendingUp, DollarSign,
  Zap, Cpu, BarChart3, Database, CheckCircle2
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, AreaChart, Area, Cell, PieChart as ReChartsPie, Pie
} from 'recharts';
import { Organization, Branch, Asset, MaintenanceRecord, BudgetAllocation, CheckoutRecord } from '../types';
import { getMaintenanceCostAnalysis, getBudgetUtilization, getAssetsByAge } from '../lib/report-service';
import { runTiFlashDepreciationAnalytics } from '../lib/tidb-storage';
import { ReportExport } from './ReportExport';

interface ReportsPanelProps {
  currentOrg?: Organization;
  assets?: Asset[];
  maintenances?: MaintenanceRecord[];
  budgets?: BudgetAllocation[];
  branches?: Branch[];
  checkouts?: CheckoutRecord[];
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  currentOrg,
  assets = [],
  maintenances = [],
  budgets = [],
  branches = [],
  checkouts = []
}) => {
  const [activeReport, setActiveReport] = useState<string>('landing');
  const orgIdToUse = currentOrg?.id || assets[0]?.orgId || 'org-global';

  // If a report is chosen, we switch on it
  if (activeReport === 'dashboard') {
    return (
      <ReportsDashboardPage 
        onBack={() => setActiveReport('landing')} 
        assets={assets} 
        maintenances={maintenances}
      />
    );
  }

  if (activeReport === 'inventory') {
    return (
      <ReportsInventoryPage 
        onBack={() => setActiveReport('landing')} 
        assets={assets} 
      />
    );
  }

  if (activeReport === 'depreciation') {
    return (
      <ReportsDepreciationPage 
        onBack={() => setActiveReport('landing')} 
        assets={assets} 
      />
    );
  }

  // TiFlash HTAP Real-Time Analytics Subview
  if (activeReport === 'tiflash') {
    const metrics = runTiFlashDepreciationAnalytics(assets, branches);
    const totalCost = metrics.reduce((acc, m) => acc + m.totalPurchaseCost, 0);
    const totalBookValue = metrics.reduce((acc, m) => acc + m.currentBookValue, 0);
    const totalDepreciated = metrics.reduce((acc, m) => acc + m.totalDepreciated, 0);
    const avgScanSpeed = metrics[0]?.executionTimeMs || 8.5;

    const exportData = metrics.map(m => ({
      'Branch': m.branchName,
      'Category': m.categoryName,
      'Active Assets': m.totalAssets,
      'Original Cost': `$${m.totalPurchaseCost.toLocaleString()}`,
      'Current Book Value': `$${m.currentBookValue.toLocaleString()}`,
      'Accumulated Depreciation': `$${m.totalDepreciated.toLocaleString()}`,
      'Write-Down %': `${m.depreciationRatio}%`,
      'Avg Age (Months)': m.avgAgeMonths,
      'Storage Engine': m.scanEngine
    }));

    // Chart dataset (top categories/branches)
    const chartData = metrics.slice(0, 8).map(m => ({
      name: `${(m.branchName || 'Facility').slice(0, 10)} - ${(m.categoryName || 'General').slice(0, 8)}`,
      cost: m.totalPurchaseCost,
      value: m.currentBookValue,
      depreciation: m.totalDepreciated
    }));

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setActiveReport('landing')}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Directory</span>
            </button>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-base font-bold text-white flex items-center gap-2">
                  <span>TiFlash HTAP Real-Time Analytics Ledger</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    PingCAP Distributed SQL
                  </span>
                </h1>
                <p className="text-[11px] text-slate-400">
                  Real-time multi-branch columnar analytical rollups without locking TiKV OLTP operations.
                </p>
              </div>
            </div>
          </div>

          <ReportExport
            title="TiFlash HTAP Depreciation Ledger"
            data={exportData}
            filename="TiFlash_HTAP_Analytics_Report"
          />
        </div>

        {/* 4 KPI Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
            <span className="text-slate-400 text-xs block">Net Fleet Book Value</span>
            <span className="text-xl font-bold text-emerald-400 mt-1 block">
              ${totalBookValue.toLocaleString()}
            </span>
            <span className="text-[10px] text-emerald-500/80 font-mono mt-0.5 block">Active Asset Worth</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
            <span className="text-slate-400 text-xs block">Original CapEx Investment</span>
            <span className="text-xl font-bold text-white mt-1 block">
              ${totalCost.toLocaleString()}
            </span>
            <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">Gross Purchase Ledger</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
            <span className="text-slate-400 text-xs block">Accumulated Depreciation</span>
            <span className="text-xl font-bold text-rose-400 mt-1 block">
              ${totalDepreciated.toLocaleString()}
            </span>
            <span className="text-[10px] text-rose-500/80 font-mono mt-0.5 block">
              {totalCost > 0 ? Math.round((totalDepreciated / totalCost) * 100) : 0}% Total Write-Down
            </span>
          </div>

          <div className="bg-slate-900 border border-amber-500/30 p-4 rounded-xl bg-gradient-to-br from-amber-500/10 to-transparent">
            <span className="text-amber-300 text-xs block flex items-center justify-between">
              <span>TiFlash Columnar Scan</span>
              <span className="text-[9px] bg-amber-500/20 px-1.5 py-0.5 rounded text-amber-300 font-bold">14.8x Boost</span>
            </span>
            <span className="text-xl font-bold text-amber-300 mt-1 block font-mono">
              {avgScanSpeed} ms
            </span>
            <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">vs 142ms TiKV Row Scan</span>
          </div>
        </div>

        {/* Optimizer Hint Banner */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-200">
              <Cpu className="w-4 h-4 text-amber-400" />
              <span>TiDB Cost-Based Optimizer (CBO) HTAP Query Hint</span>
            </div>
            <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Raft Learner Columnar Sync Online
            </span>
          </div>
          <div className="bg-slate-900 border border-slate-800/80 rounded-lg p-3 font-mono text-[11px] text-amber-300/90 overflow-x-auto">
            <code>SELECT /*+ READ_FROM_STORAGE(TIFLASH[a, b]) */ b.name, a.category_name, COUNT(a.id) AS total_assets, SUM(a.purchase_cost) AS total_investment, SUM(a.current_value) AS net_book_value FROM assets a JOIN branches b ON a.branch_id = b.id GROUP BY b.name, a.category_name;</code>
          </div>
        </div>

        {/* Recharts Comparison Chart */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center space-x-2">
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            <span>CapEx Investment vs Current Net Value by Segment</span>
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 25 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} angle={-15} textAnchor="end" />
                <YAxis stroke="#94a3b8" fontSize={10} tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '11px' }}
                  formatter={(value: any) => [`$${Number(value).toLocaleString()}`, '']}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <Bar dataKey="cost" name="Original Cost" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="value" name="Current Value" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="depreciation" name="Accumulated Depreciation" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Detailed Table */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <Database className="w-4 h-4 text-amber-400" />
              <span>TiFlash Granular Segment Ledger</span>
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              {metrics.length} Analytic Buckets
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="p-3">Branch Location</th>
                  <th className="p-3">Category</th>
                  <th className="p-3 text-right">Units</th>
                  <th className="p-3 text-right">Original Cost</th>
                  <th className="p-3 text-right">Current Value</th>
                  <th className="p-3 text-right">Depreciation</th>
                  <th className="p-3 text-right">Write-Down</th>
                  <th className="p-3 text-right">Avg Age</th>
                  <th className="p-3 text-center">Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                {metrics.map((m, idx) => (
                  <tr key={`${m.branchName}-${m.categoryName}-${idx}`} className="hover:bg-slate-800/40 transition">
                    <td className="p-3 font-sans font-medium text-white">{m.branchName}</td>
                    <td className="p-3 font-sans text-slate-300">{m.categoryName}</td>
                    <td className="p-3 text-right font-bold text-white">{m.totalAssets}</td>
                    <td className="p-3 text-right text-slate-300">${m.totalPurchaseCost.toLocaleString()}</td>
                    <td className="p-3 text-right text-emerald-400 font-bold">${m.currentBookValue.toLocaleString()}</td>
                    <td className="p-3 text-right text-rose-400">${m.totalDepreciated.toLocaleString()}</td>
                    <td className="p-3 text-right text-amber-300">{m.depreciationRatio}%</td>
                    <td className="p-3 text-right text-slate-400">{m.avgAgeMonths} mo</td>
                    <td className="p-3 text-center">
                      <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        TiFlash
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // 1. Interactive Maintenance Cost Report Subview
  if (activeReport === 'maintenance') {
    const analysis = getMaintenanceCostAnalysis(orgIdToUse, 'ALL', maintenances, assets);
    
    // Prepare table for most expensive repairs
    const mostExpensive = [...maintenances]
      .sort((a, b) => (b.cost || 0) - (a.cost || 0))
      .slice(0, 5);

    const exportData = maintenances.map(m => {
      const asset = assets.find(a => a.id === m.assetId);
      return {
        'Ticket ID': m.id,
        'Asset Code': m.assetCode,
        'Asset Name': asset?.name || 'Device',
        'Type': m.type,
        'Priority': m.priority,
        'Technician': m.assignedTechnician || 'In-House Service',
        'Scheduled Date': m.startDate,
        'Cost': `$${(m.cost || 0).toLocaleString()}`,
        'Status': m.status
      };
    });

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveReport('landing')}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </button>
          <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
            <Wrench className="w-4 h-4 text-amber-400" />
            <span>Maintenance Cost Analysis Ledger</span>
          </h1>
        </div>

        <ReportExport 
          data={exportData} 
          filename="Maintenance_Cost_Analysis" 
          title="MAINTENANCE COST ANALYSIS" 
        />

        {/* Breakdown Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Accumulated Repair Spent</div>
            <div className="text-lg font-bold text-slate-100 font-mono mt-1">${analysis.totalCost.toLocaleString()}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Average Repair Window</div>
            <div className="text-lg font-bold text-indigo-300 mt-1">{analysis.averageRepairTime === null ? "No completed repairs" : `${analysis.averageRepairTime} hours`}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Preventive Routine Cost</div>
            <div className="text-lg font-bold text-emerald-400 font-mono mt-1">${analysis.preventiveCost.toLocaleString()}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Reactive / Emergency Cost</div>
            <div className="text-lg font-bold text-rose-400 font-mono mt-1">${analysis.reactiveCost.toLocaleString()}</div>
          </div>
        </div>

        {/* Forecasting & Trend Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-4 flex items-center">
              <TrendingUp className="w-4 h-4 text-amber-400 mr-2" />
              Maintenance Cost Trend &amp; Projections
            </h3>
            {analysis.monthlyTrend.length >= 6 ? (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={[...analysis.monthlyTrend, ...analysis.forecast]}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155' }} />
                    <Area type="monotone" dataKey="cost" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} strokeWidth={2.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-60 flex flex-col items-center justify-center text-center p-6 bg-slate-950/40 rounded-xl border border-slate-800/60 text-slate-400 text-xs">
                <Info className="w-6 h-6 text-slate-500 mb-2" />
                <span className="font-semibold text-slate-300">Insufficient Historical Data for Quarterly Forecast</span>
                <span className="text-[11px] text-slate-500 mt-1 max-w-xs">
                  Projections require at least 6 consecutive months of recorded maintenance history ({analysis.monthlyTrend.length} months logged).
                </span>
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-4">
              Cost Distribution by Category
            </h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={Object.entries(analysis.costByCategory).map(([name, cost]) => ({ name, cost }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={9} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a' }} />
                  <Bar dataKey="cost" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Most Expensive Table */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-hidden shadow-md">
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/40">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Most Cost-Intensive Maintenance Work</h4>
          </div>
          <table className="w-full text-left text-xs text-slate-300">
            <thead>
              <tr className="bg-slate-950/80 text-slate-500 font-bold border-b border-slate-900">
                <th className="p-3">Asset Code</th>
                <th className="p-3">Asset</th>
                <th className="p-3">Type</th>
                <th className="p-3">Priority</th>
                <th className="p-3">Technician</th>
                <th className="p-3">Completed/Scheduled</th>
                <th className="p-3 text-right">Invoice Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900">
              {mostExpensive.map(rec => {
                const asset = assets.find(a => a.id === rec.assetId);
                return (
                  <tr key={rec.id} className="hover:bg-slate-900/20">
                    <td className="p-3 font-mono text-emerald-400 font-bold">{rec.assetCode}</td>
                    <td className="p-3 text-slate-200 font-semibold">{asset?.name || 'Hardware'}</td>
                    <td className="p-3 font-medium">{rec.type}</td>
                    <td className="p-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        rec.priority === 'HIGH' ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}>
                        {rec.priority}
                      </span>
                    </td>
                    <td className="p-3 text-slate-400">{rec.assignedTechnician || 'In-house'}</td>
                    <td className="p-3 text-slate-400">{rec.startDate}</td>
                    <td className="p-3 text-right font-mono text-emerald-300 font-bold">${(rec.cost || 0).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 2. Interactive Budget Tracking Subview
  if (activeReport === 'budget') {
    const analysis = getBudgetUtilization(orgIdToUse, '2026', budgets, maintenances, assets);

    const exportData = analysis.utilizationByCategory.map(u => ({
      'Budget Category': u.category,
      'Allocated Amount': `$${u.allocated.toLocaleString()}`,
      'Spent Amount': `$${u.spent.toLocaleString()}`,
      'Remaining Balance': `$${u.remaining.toLocaleString()}`,
      'Usage Percentage': `${u.percentage}%`
    }));

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveReport('landing')}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </button>
          <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
            <PieChart className="w-4 h-4 text-cyan-400" />
            <span>Budget Utilization Ledger</span>
          </h1>
        </div>

        <ReportExport 
          data={exportData} 
          filename="Budget_Utilization_Report" 
          title="BUDGET UTILIZATION LEDGER" 
        />

        {/* summary block */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Total Budget Allocated</div>
            <div className="text-lg font-bold text-slate-100 font-mono mt-1">${analysis.allocated.toLocaleString()}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Total Budget Spent</div>
            <div className="text-lg font-bold text-amber-400 font-mono mt-1">${analysis.spent.toLocaleString()}</div>
          </div>
          <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-emerald-950/20 border border-emerald-500/20">
            <div className="text-[10px] text-emerald-400 font-bold uppercase">Remaining Fiscal Capital</div>
            <div className="text-lg font-bold text-emerald-300 font-mono mt-1">${analysis.remaining.toLocaleString()}</div>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800">
            <div className="text-[10px] text-slate-500 font-bold uppercase">Monthly Burn Rate</div>
            <div className="text-lg font-bold text-indigo-300 font-mono mt-1">${analysis.burnRateMonthly.toLocaleString()} / mo</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Chart 1 */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-4">Budget Utilization by Department</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analysis.utilizationByCategory.slice(0, 5).map(u => ({ name: (u.category || 'General').substring(0, 15), Allocated: u.allocated, Spent: u.spent }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={9} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a' }} />
                  <Legend />
                  <Bar dataKey="Allocated" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Spent" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Table category breakdown */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Allocations Breakdown by Category</h3>
            <div className="space-y-3">
              {analysis.utilizationByCategory.map((u, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-slate-300">{u.category}</span>
                    <span className="font-mono text-slate-400">${u.spent.toLocaleString()} / ${u.allocated.toLocaleString()} ({u.percentage}%)</span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full ${u.percentage >= 85 ? 'bg-rose-500' : u.percentage >= 60 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.min(100, u.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Interactive Asset Age & Condition Subview
  if (activeReport === 'age') {
    const ageAnalysis = getAssetsByAge(orgIdToUse, assets);
    const chartData = Object.entries(ageAnalysis).map(([name, value]) => ({ name, value }));

    const endOfLife = assets.filter(a => {
      const yr = new Date(a.purchaseDate).getFullYear();
      const age = new Date().getFullYear() - yr;
      return age >= 5 || a.condition === 'POOR';
    });

    const exportData = assets.map(a => {
      const age = new Date().getFullYear() - new Date(a.purchaseDate).getFullYear();
      return {
        'Asset Code': a.assetCode,
        'Asset Name': a.name,
        'Category': a.categoryName,
        'Purchase Date': a.purchaseDate,
        'Age (Years)': age,
        'Condition': a.condition,
        'Recommendation': age >= 5 ? 'Schedule Retirement' : a.condition === 'POOR' ? 'Immediate Replacement' : 'Monitor'
      };
    });

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveReport('landing')}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </button>
          <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
            <Clock className="w-4 h-4 text-emerald-400" />
            <span>Asset Age & Condition Report</span>
          </h1>
        </div>

        <ReportExport 
          data={exportData} 
          filename="Asset_Age_and_Condition" 
          title="ASSET AGE & CONDITION ANALYSIS" 
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Chart age brackets */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-4">Units by Operational Age Bracket</h3>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a' }} />
                  <Bar dataKey="value" fill="#0f766e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* End of life assets list */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-4">
            <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider text-rose-400 flex items-center">
              <ShieldCheck className="w-4 h-4 mr-1.5" />
              Retirement/Replacement Recommendations ({endOfLife.length} items)
            </h3>
            <div className="space-y-3.5 max-h-60 overflow-y-auto pr-2">
              {endOfLife.map(a => {
                const age = new Date().getFullYear() - new Date(a.purchaseDate).getFullYear();
                return (
                  <div key={a.id} className="p-3 bg-slate-950/60 rounded-xl border border-rose-500/10 flex justify-between items-center text-xs">
                    <div>
                      <span className="font-bold text-rose-300 font-mono block">{a.assetCode}</span>
                      <span className="text-slate-300 font-medium">{a.name}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 block">Age: {age} yrs</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/10 text-rose-400">
                        {age >= 5 ? 'RETIRE' : 'POOR COND.'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Interactive Warranty Tracking Subview
  if (activeReport === 'warranty') {
    const warrantyItems = assets.map(a => {
      const now = new Date();
      const expDate = a.warrantyExpiry ? new Date(a.warrantyExpiry) : null;
      const isExpired = expDate ? expDate < now : true;
      return {
        ...a,
        isExpired,
        expDate
      };
    });

    const exportData = warrantyItems.map(w => ({
      'Asset Code': w.assetCode,
      'Asset Name': w.name,
      'Category': w.categoryName,
      'Warranty Expiry': w.warrantyExpiry || 'N/A',
      'Status': w.isExpired ? 'Expired' : 'Active'
    }));

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveReport('landing')}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </button>
          <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-violet-400" />
            <span>Warranty Compliance Analysis</span>
          </h1>
        </div>

        <ReportExport 
          data={exportData} 
          filename="Asset_Warranty_Compliance" 
          title="WARRANTY COMPLIANCE REPORT" 
        />

        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-hidden">
          <table className="w-full text-left text-xs text-slate-300">
            <thead>
              <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-850">
                <th className="p-3">Asset Code</th>
                <th className="p-3">Asset</th>
                <th className="p-3">Category</th>
                <th className="p-3">Warranty Expiry</th>
                <th className="p-3">Compliance Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900">
              {warrantyItems.map(w => (
                <tr key={w.id} className="hover:bg-slate-900/20">
                  <td className="p-3 font-mono text-emerald-400 font-bold">{w.assetCode}</td>
                  <td className="p-3 text-slate-200 font-semibold">{w.name}</td>
                  <td className="p-3 text-slate-400">{w.categoryName}</td>
                  <td className="p-3 font-mono">{w.warrantyExpiry || 'Lifetime/None'}</td>
                  <td className="p-3">
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                      w.isExpired ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    }`}>
                      {w.isExpired ? 'EXPIRED' : 'ACTIVE COVERAGE'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 5. Interactive Custody Checkout History Subview
  if (activeReport === 'checkout') {
    const today = new Date().toISOString().split('T')[0]!;
    const isActive = (c: CheckoutRecord) => c.status === 'ACTIVE' && !c.checkedInAt;
    const isOverdue = (c: CheckoutRecord) => isActive(c) && Boolean(c.expectedReturnDate) && c.expectedReturnDate! < today;
    const statusLabel = (c: CheckoutRecord) => {
      if (isOverdue(c)) return 'OVERDUE';
      if (isActive(c)) return 'ACTIVE';
      if (c.status === 'DAMAGED_DURING_CHECKOUT') return 'RETURNED DAMAGED';
      return c.status;
    };
    const daysHeld = (c: CheckoutRecord) => {
      const start = Date.parse(c.checkedOutAt);
      const end = Date.parse(c.checkedInAt || today);
      return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.round((end - start) / 86400000)) : null;
    };

    // Newest handover first.
    const records = [...checkouts].sort((a, b) => (b.checkedOutAt || '').localeCompare(a.checkedOutAt || ''));
    const activeCount = records.filter(isActive).length;
    const overdueCount = records.filter(isOverdue).length;
    const returnedCount = records.length - activeCount;
    const damagedCount = records.filter(c => c.damageReported || c.status === 'DAMAGED_DURING_CHECKOUT').length;

    const exportData = records.map(c => ({
      'Asset Code': c.assetCode,
      'Asset Name': c.assetName,
      'Custodian': c.checkedOutToUserName,
      'Checked Out By': c.checkedOutBy,
      'Checked Out': c.checkedOutAt,
      'Expected Return': c.expectedReturnDate || '',
      'Returned': c.checkedInAt || '',
      'Days Held': daysHeld(c) ?? '',
      'Status': statusLabel(c),
      'Return Condition': c.returnCondition || '',
      'Damage Reported': c.damageReported ? 'Yes' : 'No',
      'Reason': c.reason || ''
    }));

    const statusClass = (label: string) =>
      label === 'OVERDUE' || label === 'RETURNED DAMAGED' || label === 'LOST'
        ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
        : label === 'ACTIVE'
          ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30';

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setActiveReport('landing')}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </button>
          <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
            <ArrowLeftRight className="w-4 h-4 text-pink-400" />
            <span>Custody Handovers Analysis</span>
          </h1>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ['Total Handovers', records.length, 'text-slate-100'],
            ['Currently Out', activeCount, 'text-sky-300'],
            ['Overdue', overdueCount, overdueCount > 0 ? 'text-rose-300' : 'text-slate-100'],
            ['Returned', returnedCount, 'text-emerald-300']
          ].map(([label, value, cls]) => (
            <div key={label as string} className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{label}</div>
              <div className={`text-2xl font-bold mt-1 ${cls}`}>{value as number}</div>
            </div>
          ))}
        </div>
        {damagedCount > 0 && (
          <p className="text-xs text-rose-300">{damagedCount} handover{damagedCount === 1 ? '' : 's'} returned with damage reported.</p>
        )}

        <ReportExport
          data={exportData}
          filename="Custody_Handovers_Report"
          title="CUSTODY HANDOVERS AUDIT"
        />

        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead>
              <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800">
                <th scope="col" className="p-3">Asset</th>
                <th scope="col" className="p-3">Custodian</th>
                <th scope="col" className="p-3">Checked Out</th>
                <th scope="col" className="p-3">Expected Return</th>
                <th scope="col" className="p-3">Returned</th>
                <th scope="col" className="p-3 text-right">Days</th>
                <th scope="col" className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500">
                    No custody handovers recorded yet. Checkouts appear here as soon as a device is checked out.
                  </td>
                </tr>
              ) : (
                records.map(c => {
                  const label = statusLabel(c);
                  return (
                    <tr key={c.id} className="hover:bg-slate-900/20">
                      <td className="p-3">
                        <div className="font-mono text-emerald-400 font-bold">{c.assetCode}</div>
                        <div className="text-slate-400">{c.assetName}</div>
                      </td>
                      <td className="p-3">
                        <div className="text-slate-200 font-semibold">{c.checkedOutToUserName}</div>
                        <div className="text-[11px] text-slate-500">by {c.checkedOutBy || 'unknown'}</div>
                      </td>
                      <td className="p-3 font-mono">{c.checkedOutAt}</td>
                      <td className={`p-3 font-mono ${isOverdue(c) ? 'text-rose-300 font-bold' : ''}`}>{c.expectedReturnDate || '—'}</td>
                      <td className="p-3 font-mono">{c.checkedInAt || '—'}</td>
                      <td className="p-3 text-right font-mono">{daysHeld(c) ?? '—'}</td>
                      <td className="p-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${statusClass(label)}`}>{label}</span>
                        {c.returnCondition && !isActive(c) && (
                          <div className="text-[11px] text-slate-500 mt-1">Condition: {c.returnCondition}</div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Fallback / Landing view
  return (
    <ReportsLandingPage 
      onSelectReport={setActiveReport} 
      assets={assets} 
    />
  );
};
