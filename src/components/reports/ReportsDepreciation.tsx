import React, { useState, useMemo } from 'react';
import { 
  ArrowLeft, Filter, TrendingDown, BookOpen, RefreshCw, 
  HelpCircle, DollarSign, Calendar, ChevronDown, ChevronRight
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line
} from 'recharts';
import { Asset } from '../../types';
import { ReportExport } from '../ReportExport';

// Same model as the rest of the app (dashboard forecast, asset detail): 3-year life, 10% residual.
const USEFUL_LIFE_YEARS = 3;
const SALVAGE_FACTOR = 0.1;
const CURRENT_YEAR = new Date().getFullYear();

/** Whole months from purchase to asOf, or null when the purchase date is missing/invalid. */
function ageInMonths(purchaseDate: string | undefined, asOf: Date): number | null {
  const p = purchaseDate ? new Date(purchaseDate) : null;
  if (!p || isNaN(p.getTime())) return null;
  let months = (asOf.getFullYear() - p.getFullYear()) * 12 + (asOf.getMonth() - p.getMonth());
  if (asOf.getDate() < p.getDate()) months -= 1;
  return Math.max(0, months);
}

/** The current fiscal year is valued as of today; any later year as of its year end. */
function fiscalYearAsOf(year: number): Date {
  const now = new Date();
  return year <= now.getFullYear() ? now : new Date(year, 11, 31);
}

function depreciateAsOf(asset: Asset, method: 'STRAIGHT_LINE' | 'DOUBLE_DECLINING', asOf: Date) {
  const cost = Math.max(0, Number(asset.purchaseCost) || 0);
  const salvage = cost * SALVAGE_FACTOR;
  const months = ageInMonths(asset.purchaseDate, asOf) ?? 0;
  let book: number;
  let annual: number;
  if (method === 'STRAIGHT_LINE') {
    annual = (cost - salvage) / USEFUL_LIFE_YEARS;
    book = Math.max(salvage, cost - Math.min(cost - salvage, (annual / 12) * months));
  } else {
    // Double declining balance, pro-rated by month within the current year.
    const rate = 2 / USEFUL_LIFE_YEARS;
    book = cost;
    for (let y = 0; y < Math.floor(months / 12); y++) book = Math.max(salvage, book - book * rate);
    annual = Math.min(book - salvage, book * rate);
    book = Math.max(salvage, book - book * rate * ((months % 12) / 12));
  }
  return {
    annualDepreciation: Math.round(Math.max(0, annual)),
    accumulatedDepreciation: Math.round(cost - book),
    bookValue: Math.round(book)
  };
}

interface ReportsDepreciationProps {
  onBack: () => void;
  assets?: Asset[];
  branches?: Array<{ id: string; name: string }>;
}

export default function ReportsDepreciationPage({
  onBack,
  assets = [],
  branches = []
}: ReportsDepreciationProps) {
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [deprMethod, setDeprMethod] = useState<'STRAIGHT_LINE' | 'DOUBLE_DECLINING'>('STRAIGHT_LINE');
  const [fiscalYear, setFiscalYear] = useState<string>(String(CURRENT_YEAR));

  const branchOptions = useMemo(() => {
    if (branches && branches.length > 0) return branches;
    const map = new Map<string, string>();
    assets.forEach(a => {
      if (a.branchId && a.branchName) map.set(a.branchId, a.branchName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [branches, assets]);

  // Toggle for category groups
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    'Heavy Mining Machinery': true,
    'IT Servers & Infrastructure': true
  });

  const toggleCategory = (catName: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [catName]: !prev[catName]
    }));
  };

  // 1. Calculate assets matching filters and run depreciation models
  const reportData = useMemo(() => {
    const filtered = assets.filter(a => selectedBranch === 'ALL' || a.branchId === selectedBranch);

    let totalPurchaseValue = 0;
    let totalAccumulated = 0;
    let totalBookValue = 0;
    let combinedAge = 0;
    let datedCount = 0;

    const fyAsOf = fiscalYearAsOf(parseInt(fiscalYear));

    // Group items by category
    const categoryGroups: Record<string, any[]> = {};

    filtered.forEach(asset => {
      const calc = depreciateAsOf(asset, deprMethod, fyAsOf);
      totalPurchaseValue += asset.purchaseCost || 0;
      totalAccumulated += calc.accumulatedDepreciation;
      totalBookValue += calc.bookValue;

      const months = ageInMonths(asset.purchaseDate, fyAsOf);
      const age = months === null ? 0 : parseFloat((months / 12).toFixed(1));
      if (months !== null) {
        combinedAge += months / 12;
        datedCount += 1;
      }

      const cat = asset.categoryName || 'General';
      if (!categoryGroups[cat]) {
        categoryGroups[cat] = [];
      }

      categoryGroups[cat].push({
        ...asset,
        calculated: calc,
        ageYears: age
      });
    });

    const averageAge = datedCount > 0 ? parseFloat((combinedAge / datedCount).toFixed(1)) : 0;

    // Build trend chart data: the selected fiscal year, then the four year-ends after it.
    const baseYear = parseInt(fiscalYear);
    const trendChart = [];
    for (let yrOffset = 0; yrOffset < 5; yrOffset++) {
      const asOf = fiscalYearAsOf(baseYear + yrOffset);
      let cumulativeBookValue = 0;
      let cumulativeDepreciation = 0;
      filtered.forEach(asset => {
        const calc = depreciateAsOf(asset, deprMethod, asOf);
        cumulativeBookValue += calc.bookValue;
        cumulativeDepreciation += calc.accumulatedDepreciation;
      });
      trendChart.push({
        year: String(baseYear + yrOffset),
        'Book Value': Math.round(cumulativeBookValue),
        'Accumulated Depreciation': Math.round(cumulativeDepreciation)
      });
    }

    return {
      totalPurchaseValue,
      totalAccumulated,
      totalBookValue,
      averageAge,
      categoryGroups,
      trendChart,
      totalCount: filtered.length
    };
  }, [selectedBranch, deprMethod, fiscalYear, assets]);

  // Format flattened rows for file exports
  const exportData = useMemo(() => {
    const rows: any[] = [];
    const groups = reportData.categoryGroups as Record<string, any[]>;
    Object.entries(groups).forEach(([catName, items]) => {
      items.forEach(item => {
        rows.push({
          'Asset Code': item.assetCode,
          'Asset Name': item.name,
          'Category': catName,
          'Purchase Date': item.purchaseDate,
          'Age (Years)': item.ageYears,
          'Purchase Cost': `$${(item.purchaseCost || 0).toLocaleString()}`,
          'Annual Depreciation': `$${(item.calculated.annualDepreciation || 0).toLocaleString()}`,
          'Accumulated Depr.': `$${(item.calculated.accumulatedDepreciation || 0).toLocaleString()}`,
          'Book Value (Fiscal)': `$${(item.calculated.bookValue || 0).toLocaleString()}`
        });
      });
    });
    return rows;
  }, [reportData]);

  return (
    <div className="space-y-6">
      {/* Top Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Directory</span>
        </button>

        <h1 className="text-base font-bold text-slate-100 flex items-center space-x-2">
          <TrendingDown className="w-4 h-4 text-rose-400" />
          <span>Capital Assets Depreciation Ledger</span>
        </h1>
      </div>

      {/* Settings filter block */}
      <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-4 shadow-md">
        <h2 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
          <Calendar className="w-4 h-4 text-rose-400 mr-1.5" />
          Depreciation Parameters
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* Branch */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase text-slate-500">Branch Location</label>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="w-full bg-slate-950 text-slate-300 text-xs font-medium border border-slate-800 focus:border-rose-500 focus:outline-none rounded-xl px-3 py-2.5"
            >
              <option value="ALL">All Branches</option>
              {branchOptions.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          {/* Model Method */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase text-slate-500">Depreciation Model Formula</label>
            <select
              value={deprMethod}
              onChange={(e) => setDeprMethod(e.target.value as any)}
              className="w-full bg-slate-950 text-slate-300 text-xs font-medium border border-slate-800 focus:border-rose-500 focus:outline-none rounded-xl px-3 py-2.5"
            >
              <option value="STRAIGHT_LINE">Straight-Line Method (3-yr life, 10% residual)</option>
              <option value="DOUBLE_DECLINING">Double Declining Balance Method (67% p.a.)</option>
            </select>
          </div>

          {/* Fiscal Year */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold uppercase text-slate-500">Fiscal Calculation Year</label>
            <select
              value={fiscalYear}
              onChange={(e) => setFiscalYear(e.target.value)}
              className="w-full bg-slate-950 text-slate-300 text-xs font-medium border border-slate-800 focus:border-rose-500 focus:outline-none rounded-xl px-3 py-2.5"
            >
              {[0, 1, 2].map(k => {
                const y = CURRENT_YEAR + k;
                return <option key={y} value={String(y)}>FY {y} ({k === 0 ? 'Current' : 'Forecast'})</option>;
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Export component */}
      <ReportExport 
        data={exportData} 
        filename={`Asset_Depreciation_Report_${fiscalYear}`} 
        title={`ASSET DEPRECIATION ANALYSIS - FY ${fiscalYear}`} 
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {/* Card 1 */}
        <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Total Book Entry Price</span>
          <span className="text-base font-bold text-slate-100 font-mono mt-1">
            ${reportData.totalPurchaseValue.toLocaleString()}
          </span>
          <span className="text-[9px] text-slate-500 mt-1">Historical capital expense</span>
        </div>

        {/* Card 2 */}
        <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Accumulated Depreciation</span>
          <span className="text-base font-bold text-rose-400 font-mono mt-1">
            {reportData.totalAccumulated > 0 ? '-' : ''}${reportData.totalAccumulated.toLocaleString()}
          </span>
          <span className="text-[9px] text-rose-500/80 mt-1">Devalued lifetime wear</span>
        </div>

        {/* Card 3 */}
        <div className="p-4 rounded-xl bg-gradient-to-br from-slate-900 to-emerald-950/20 border border-emerald-500/20 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-tight">Current Asset Net Book Value</span>
          <span className="text-base font-bold text-emerald-300 font-mono mt-1">
            ${reportData.totalBookValue.toLocaleString()}
          </span>
          <span className="text-[9px] text-emerald-500 mt-1">Combined balance-sheet value</span>
        </div>

        {/* Card 4 */}
        <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight">Average Asset Age</span>
          <span className="text-base font-bold text-indigo-300 mt-1">
            {reportData.averageAge} years
          </span>
          <span className="text-[9px] text-indigo-500 mt-1">Avg since registration</span>
        </div>
      </div>

      {/* Projection Trend Graph */}
      <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-4 flex items-center">
          <TrendingDown className="w-4 h-4 text-emerald-400 mr-2" />
          Projected Capital Depreciation Trend (5-Year Forecast Window)
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={reportData.trendChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="year" stroke="#64748b" fontSize={10} tickLine={false} />
              <YAxis stroke="#64748b" fontSize={10} tickLine={false} />
              <Tooltip 
                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px' }}
              />
              <Legend verticalAlign="top" height={36} />
              <Line type="monotone" dataKey="Book Value" stroke="#0f766e" strokeWidth={3} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="Accumulated Depreciation" stroke="#ef4444" strokeWidth={2} strokeDasharray="5 5" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Grouped Details Table */}
      <div className="space-y-4">
        <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center">
          <BookOpen className="w-4 h-4 text-rose-400 mr-1.5" />
          Ledger breakdowns grouped by Category ({Object.keys(reportData.categoryGroups as Record<string, any[]>).length} Groups)
        </h3>

        {Object.entries(reportData.categoryGroups as Record<string, any[]>).map(([catName, items]) => {
          const isExpanded = expandedCategories[catName] ?? false;
          
          // Calculate category totals
          const catPurchaseTotal = items.reduce((sum, item) => sum + item.purchaseCost, 0);
          const catBookTotal = items.reduce((sum, item) => sum + item.calculated.bookValue, 0);
          const catDepTotal = items.reduce((sum, item) => sum + item.calculated.accumulatedDepreciation, 0);

          return (
            <div key={catName} className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-hidden shadow-md">
              {/* Category Header */}
              <div 
                onClick={() => toggleCategory(catName)}
                className="p-4 bg-slate-900/60 flex items-center justify-between cursor-pointer hover:bg-slate-900 transition-colors"
              >
                <div className="flex items-center space-x-2.5">
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                  <span className="text-xs font-bold text-slate-200 uppercase tracking-wide">
                    {catName} ({items.length} assets)
                  </span>
                </div>

                <div className="flex items-center space-x-6 text-[11px] font-mono font-bold text-slate-400">
                  <div>Cost: <span className="text-slate-100">${catPurchaseTotal.toLocaleString()}</span></div>
                  <div>Accum Depr: <span className="text-rose-400">{catDepTotal > 0 ? "-" : ""}${catDepTotal.toLocaleString()}</span></div>
                  <div>Book Value: <span className="text-emerald-400">${catBookTotal.toLocaleString()}</span></div>
                </div>
              </div>

              {/* Category Items list */}
              {isExpanded && (
                <div className="overflow-x-auto border-t border-slate-850">
                  <table className="w-full text-left text-slate-300 text-xs">
                    <thead>
                      <tr className="bg-slate-950/80 border-b border-slate-900 text-slate-500 font-bold">
                        <th className="p-3">Asset Code</th>
                        <th className="p-3">Asset Name</th>
                        <th className="p-3">Purchase Date</th>
                        <th className="p-3 text-right">Age (Yrs)</th>
                        <th className="p-3 text-right">Purchase Cost</th>
                        <th className="p-3 text-right">Annual Depr.</th>
                        <th className="p-3 text-right">Accumulated</th>
                        <th className="p-3 text-right">Book Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900">
                      {items.map(item => (
                        <tr key={item.id} className="hover:bg-slate-900/20 transition-colors">
                          <td className="p-3 font-mono text-emerald-400 font-bold">{item.assetCode}</td>
                          <td className="p-3 text-slate-200 font-medium">{item.name}</td>
                          <td className="p-3 text-slate-400">{item.purchaseDate}</td>
                          <td className="p-3 text-right text-slate-300">{item.ageYears}</td>
                          <td className="p-3 text-right font-mono text-slate-300">${item.purchaseCost.toLocaleString()}</td>
                          <td className="p-3 text-right font-mono text-rose-400/80">${item.calculated.annualDepreciation.toLocaleString()}</td>
                          <td className="p-3 text-right font-mono text-rose-400">{item.calculated.accumulatedDepreciation > 0 ? "-" : ""}${item.calculated.accumulatedDepreciation.toLocaleString()}</td>
                          <td className="p-3 text-right font-mono text-emerald-300 font-bold">${item.calculated.bookValue.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
