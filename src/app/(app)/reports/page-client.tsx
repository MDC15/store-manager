'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { addDays, addMonths, addWeeks, format, parseISO, subDays, subMonths, subWeeks } from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Package,
  RotateCcw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney, formatNumber } from '@/lib/format';
import { ALL_ORDER_SOURCE_OPTIONS } from '@/lib/sources';
import { formatVnDate, formatVnShortDate, getVnDateString } from '@/lib/timezone';
import type { ReportDto } from '@/server/types';
import { DatePicker } from '@/components/date-picker';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const SOURCE_COLORS: Record<string, string> = {
  threads: '#0f172a',
  facebook: '#2563eb',
  instagram: '#db2777',
  zalo: '#0ea5e9',
  tiktok: '#334155',
  other: '#64748b',
  unknown: '#cbd5e1',
};

export default function ReportsPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = React.useMemo(() => getVnDateString(), []);

  const period = (searchParams.get('period') as ReportDto['period']) || 'day';
  const date = searchParams.get('date') || today;
  const from = searchParams.get('from') || today;
  const to = searchParams.get('to') || today;
  const paymentMethod = searchParams.get('paymentMethod') || 'all';
  const source = searchParams.get('source') || 'all';

  const [report, setReport] = React.useState<ReportDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const buildParams = React.useCallback(
    (overrides?: Record<string, string | undefined>) => {
      const values: Record<string, string | undefined> = {
        period,
        date: period === 'custom' ? undefined : date,
        from: period === 'custom' ? from : undefined,
        to: period === 'custom' ? to : undefined,
        paymentMethod: paymentMethod === 'all' ? undefined : paymentMethod,
        source: source === 'all' ? undefined : source,
        ...overrides,
      };
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(values)) {
        if (v) params.set(k, v);
      }
      return params.toString();
    },
    [period, date, from, to, paymentMethod, source]
  );

  const updateParams = React.useCallback(
    (changes: Record<string, string | undefined>) => {
      const qs = buildParams(changes);
      router.replace(qs ? `/reports?${qs}` : '/reports', { scroll: false });
    },
    [router, buildParams]
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = buildParams();
      const res = await apiFetch<ReportDto>(`/api/reports?${qs}`);
      setReport(res);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải báo cáo');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const shiftPeriod = (direction: -1 | 1) => {
    if (period === 'custom') return;
    const base = parseISO(`${date}T00:00:00`);
    let next: Date;
    if (period === 'day') next = direction > 0 ? addDays(base, 1) : subDays(base, 1);
    else if (period === 'week') next = direction > 0 ? addWeeks(base, 1) : subWeeks(base, 1);
    else next = direction > 0 ? addMonths(base, 1) : subMonths(base, 1);
    updateParams({ date: format(next, 'yyyy-MM-dd') });
  };

  const periodLabel = () => {
    if (!report) return '';
    if (report.startDate === report.endDate) return formatVnDate(report.startDate);
    return `${formatVnDate(report.startDate)} – ${formatVnDate(report.endDate)}`;
  };

  const exportUrl = `/api/reports/export?${buildParams()}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Báo cáo bán hàng"
        description="Doanh số tính theo ngày tạo đơn, múi giờ Việt Nam (Asia/Ho_Chi_Minh). Đơn Hủy và Hoàn hàng không tính vào doanh số."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={exportUrl}>
              <Download className="size-4" /> Xuất CSV
            </a>
          </Button>
        }
      />

      <Card className="gap-4 py-4">
        <CardContent className="space-y-4 px-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs
              value={period}
              onValueChange={(value) => {
                const next = value as ReportDto['period'];
                if (next === 'custom') {
                  updateParams({
                    period: 'custom',
                    from: period === 'month' ? report?.startDate ?? from : date,
                    to: period === 'month' ? report?.endDate ?? to : date,
                  });
                } else {
                  updateParams({ period: next, date: date || today });
                }
              }}
            >
              <TabsList>
                <TabsTrigger value="day">Ngày</TabsTrigger>
                <TabsTrigger value="week">Tuần</TabsTrigger>
                <TabsTrigger value="month">Tháng</TabsTrigger>
                <TabsTrigger value="custom">Tùy chọn</TabsTrigger>
              </TabsList>
            </Tabs>

            {period !== 'custom' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => shiftPeriod(-1)}
                  aria-label="Kỳ trước"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <div className="flex h-8 min-w-[170px] items-center justify-center gap-1.5 rounded-lg border border-border bg-white px-3 text-sm font-medium text-slate-800">
                  <CalendarDays className="size-3.5 text-slate-400" />
                  {report ? periodLabel() : formatVnDate(date)}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => shiftPeriod(1)}
                  aria-label="Kỳ sau"
                >
                  <ChevronRight className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateParams({ date: today })}
                >
                  Hôm nay
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-44 space-y-1">
                  <Label className="text-xs text-slate-500">Từ ngày</Label>
                  <DatePicker
                    value={from}
                    onChange={(value) => updateParams({ from: value ?? today })}
                    clearable={false}
                  />
                </div>
                <div className="w-44 space-y-1">
                  <Label className="text-xs text-slate-500">Đến ngày</Label>
                  <DatePicker
                    value={to}
                    onChange={(value) => updateParams({ to: value ?? today })}
                    clearable={false}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44 space-y-1.5">
              <Label className="text-xs text-slate-500">Hình thức thanh toán</Label>
              <Select
                value={paymentMethod}
                onValueChange={(value) =>
                  updateParams({ paymentMethod: value === 'all' ? undefined : value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả (COD + CK)</SelectItem>
                  <SelectItem value="COD">Chỉ COD</SelectItem>
                  <SelectItem value="CK">Chỉ CK</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-44 space-y-1.5">
              <Label className="text-xs text-slate-500">Nguồn đơn</Label>
              <Select
                value={source}
                onValueChange={(value) =>
                  updateParams({ source: value === 'all' ? undefined : value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả nguồn</SelectItem>
                  {ALL_ORDER_SOURCE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(paymentMethod !== 'all' || source !== 'all') && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  updateParams({ paymentMethod: undefined, source: undefined })
                }
              >
                Xóa bộ lọc
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {loading && !report ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-80 rounded-xl" />
        </div>
      ) : error && !report ? (
        <EmptyState
          icon={AlertTriangle}
          title="Không thể tải báo cáo"
          description={error}
          action={
            <Button onClick={() => void load()}>
              <RotateCcw className="size-4" /> Thử lại
            </Button>
          }
        />
      ) : report ? (
        <div className={`space-y-5 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Số đơn hợp lệ"
              value={formatNumber(report.orderCount)}
              hint={`${formatNumber(report.totalQuantitySold)} sản phẩm bán ra (Σ)`}
              icon={<Package className="size-4" />}
            />
            <KpiCard
              label="Doanh thu tiền hàng"
              value={formatMoney(report.goodsRevenue)}
              hint={`Tổng phí VC thực tế ${formatMoney(report.shippingTotal)}`}
              icon={<TrendingUp className="size-4" />}
            />
            <KpiCard
              label="Tổng COD"
              value={formatMoney(report.totalCod)}
              hint={`${formatNumber(report.byPaymentMethod.COD.count)} đơn COD`}
              icon={<Wallet className="size-4" />}
            />
            <KpiCard
              label="Tổng CK"
              value={formatMoney(report.totalCk)}
              hint={`${formatNumber(report.byPaymentMethod.CK.count)} đơn CK`}
              icon={<Wallet className="size-4" />}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Tổng phí VC thực tế"
              value={formatMoney(report.shippingTotal)}
              hint="Cộng phí VC thực tế các đơn hợp lệ"
            />
            <KpiCard
              label="Tổng số lượng bán (Σ)"
              value={formatNumber(report.totalQuantitySold)}
              hint="Tổng số sản phẩm trên các đơn hợp lệ"
            />
            <KpiCard
              label="Đơn hoàn hàng"
              value={formatNumber(report.returnedCount)}
              hint="Không tính vào doanh số"
              tone="rose"
            />
            <KpiCard
              label="Đơn đã hủy"
              value={formatNumber(report.cancelledCount)}
              hint="Không tính vào doanh số"
              tone="slate"
            />
          </div>

          {report.orderCount === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="Chưa có đơn hàng hợp lệ trong kỳ"
              description={
                report.returnedCount + report.cancelledCount > 0
                  ? `Có ${report.returnedCount} đơn hoàn và ${report.cancelledCount} đơn hủy trong kỳ, không tính vào doanh số.`
                  : 'Thử chọn kỳ khác hoặc tạo đơn hàng mới.'
              }
            />
          ) : (
            <>
              <div className="grid gap-5 xl:grid-cols-2">
                <Card className="gap-4 py-5">
                  <CardHeader className="px-5">
                    <CardTitle className="text-base">Doanh thu tiền hàng theo ngày</CardTitle>
                    <CardDescription>
                      Đơn vị VND · Không gồm phí VC thực tế
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-72 px-3">
                    {mounted ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={report.byDay} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis
                            dataKey="date"
                            tickFormatter={(v: string) => formatVnShortDate(v)}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            tickFormatter={(v: number) => formatNumber(v)}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            tickLine={false}
                            axisLine={false}
                            width={64}
                          />
                          <RechartsTooltip
                            formatter={(value: unknown, name: string) => [
                              formatMoney(Number(value)),
                              name === 'goodsRevenue' ? 'Doanh thu tiền hàng' : 'Tổng COD',
                            ]}
                            labelFormatter={(label: unknown) =>
                              typeof label === 'string' ? formatVnDate(label) : ''
                            }
                            contentStyle={{
                              borderRadius: 12,
                              border: '1px solid #e2e8f0',
                              fontSize: 12,
                            }}
                          />
                          <Legend
                            formatter={(value: string) =>
                              value === 'goodsRevenue' ? 'Tiền hàng' : 'Tổng COD'
                            }
                            wrapperStyle={{ fontSize: 12 }}
                          />
                          <Bar dataKey="goodsRevenue" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={48} />
                          <Bar dataKey="codTotal" fill="#99f6e4" radius={[6, 6, 0, 0]} maxBarSize={48} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <Skeleton className="h-full w-full" />
                    )}
                  </CardContent>
                </Card>

                <Card className="gap-4 py-5">
                  <CardHeader className="px-5">
                    <CardTitle className="text-base">Số lượng bán theo sản phẩm</CardTitle>
                    <CardDescription>Đơn vị: sản phẩm</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72 px-3">
                    {mounted ? (
                      report.byProduct.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-sm text-slate-500">
                          Chưa có sản phẩm nào được bán trong kỳ
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={report.byProduct}
                            layout="vertical"
                            margin={{ top: 5, right: 20, left: 10, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                            <YAxis
                              type="category"
                              dataKey="productName"
                              width={120}
                              tick={{ fontSize: 11, fill: '#334155' }}
                              tickLine={false}
                              axisLine={false}
                            />
                            <RechartsTooltip
                              formatter={(value: unknown) => [formatNumber(Number(value)), 'Số lượng bán']}
                              contentStyle={{
                                borderRadius: 12,
                                border: '1px solid #e2e8f0',
                                fontSize: 12,
                              }}
                            />
                            <Bar dataKey="quantitySold" fill="#0f766e" radius={[0, 6, 6, 0]} maxBarSize={28} />
                          </BarChart>
                        </ResponsiveContainer>
                      )
                    ) : (
                      <Skeleton className="h-full w-full" />
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <Card className="gap-4 py-5">
                  <CardHeader className="px-5">
                    <CardTitle className="text-base">Số đơn theo nguồn</CardTitle>
                    <CardDescription>Phân bổ đơn hàng hợp lệ theo nguồn</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72 px-3">
                    {mounted ? (
                      report.bySource.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-sm text-slate-500">
                          Chưa có dữ liệu nguồn đơn
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={report.bySource}
                            margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              tickLine={false}
                              axisLine={false}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 11, fill: '#64748b' }}
                              tickLine={false}
                              axisLine={false}
                              width={32}
                            />
                            <RechartsTooltip
                              formatter={(value: unknown, name: string) => [
                                formatNumber(Number(value)),
                                name === 'orderCount' ? 'Số đơn' : 'Số lượng',
                              ]}
                              contentStyle={{
                                borderRadius: 12,
                                border: '1px solid #e2e8f0',
                                fontSize: 12,
                              }}
                            />
                            <Bar dataKey="orderCount" radius={[6, 6, 0, 0]} maxBarSize={48}>
                              {report.bySource.map((row) => (
                                <Cell
                                  key={row.source}
                                  fill={SOURCE_COLORS[row.source] ?? '#64748b'}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      )
                    ) : (
                      <Skeleton className="h-full w-full" />
                    )}
                  </CardContent>
                </Card>

                <Card className="gap-4 py-5">
                  <CardHeader className="px-5">
                    <CardTitle className="text-base">Phân bổ nguồn đơn</CardTitle>
                    <CardDescription>Chi tiết theo từng nguồn</CardDescription>
                  </CardHeader>
                  <CardContent className="px-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-5">Nguồn</TableHead>
                          <TableHead className="text-right">Số đơn</TableHead>
                          <TableHead className="text-right">SL</TableHead>
                          <TableHead className="text-right">COD</TableHead>
                          <TableHead className="pr-5 text-right">CK</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.bySource.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="py-6 text-center text-sm text-slate-500">
                              Chưa có dữ liệu
                            </TableCell>
                          </TableRow>
                        ) : (
                          report.bySource.map((row) => (
                            <TableRow key={row.source}>
                              <TableCell className="pl-5 font-medium text-slate-800">
                                {row.label}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {row.orderCount}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {row.quantitySold}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {formatMoney(row.codTotal)}
                              </TableCell>
                              <TableCell className="pr-5 text-right tabular-nums">
                                {formatMoney(row.ckTotal)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>

              <Card className="gap-4 overflow-hidden py-5">
                <CardHeader className="px-5">
                  <CardTitle className="text-base">Chi tiết theo sản phẩm</CardTitle>
                  <CardDescription>
                    Số lượng bán, tỷ trọng và doanh thu tiền hàng (không gồm phí VC thực tế)
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-5">Sản phẩm</TableHead>
                        <TableHead className="text-right">SL bán</TableHead>
                        <TableHead className="text-right">Tỷ trọng</TableHead>
                        <TableHead className="pr-5 text-right">Doanh thu tiền hàng</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.byProduct.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-6 text-center text-sm text-slate-500">
                            Chưa có sản phẩm nào được bán trong kỳ
                          </TableCell>
                        </TableRow>
                      ) : (
                        report.byProduct.map((row) => (
                          <TableRow key={row.productId}>
                            <TableCell className="pl-5">
                              <p className="font-medium text-slate-800">{row.productName}</p>
                              <p className="text-xs text-slate-400">SKU {row.sku}</p>
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatNumber(row.quantitySold)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-slate-600">
                              {row.sharePercent}%
                            </TableCell>
                            <TableCell className="pr-5 text-right font-medium tabular-nums">
                              {formatMoney(row.revenue)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card className="gap-4 py-5">
                <CardHeader className="px-5">
                  <CardTitle className="text-base">Cơ cấu thanh toán COD / CK</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 px-5 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-xl border border-teal-100 bg-teal-50/70 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-teal-900">COD</p>
                      <p className="text-xs text-teal-700">
                        {formatNumber(report.byPaymentMethod.COD.count)} đơn
                      </p>
                    </div>
                    <p className="text-lg font-bold tabular-nums text-teal-900">
                      {formatMoney(report.byPaymentMethod.COD.amount)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-blue-900">CK</p>
                      <p className="text-xs text-blue-700">
                        {formatNumber(report.byPaymentMethod.CK.count)} đơn
                      </p>
                    </div>
                    <p className="text-lg font-bold tabular-nums text-blue-900">
                      {formatMoney(report.byPaymentMethod.CK.amount)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: React.ReactNode;
  tone?: 'default' | 'rose' | 'slate';
}) {
  const valueClass =
    tone === 'rose' ? 'text-rose-600' : tone === 'slate' ? 'text-slate-700' : 'text-slate-900';
  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          {icon ? (
            <div className="flex size-8 items-center justify-center rounded-lg bg-teal-50 text-primary">
              {icon}
            </div>
          ) : null}
        </div>
        <p className={`mt-1 text-xl font-bold tracking-tight tabular-nums ${valueClass}`}>
          {value}
        </p>
        {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
