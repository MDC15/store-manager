'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  History,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import type { ProductDto } from '@/server/types';
import { StockStatusBadge } from '@/components/badges';
import { ConfirmActionDialog } from '@/components/confirm-action-dialog';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { MoneyInput } from '@/components/money-input';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ProductsResponse {
  items: ProductDto[];
  summary: {
    totalTypes: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
}

type ProductDialogState =
  | { mode: 'create' }
  | { mode: 'edit'; product: ProductDto }
  | null;

export default function InventoryPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [data, setData] = React.useState<ProductsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [filter, setFilter] = React.useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [sort, setSort] = React.useState<'name' | 'stock_asc' | 'stock_desc' | 'newest'>('name');

  const [productDialog, setProductDialog] = React.useState<ProductDialogState>(null);
  const [importProduct, setImportProduct] = React.useState<ProductDto | null>(null);
  const [adjustProduct, setAdjustProduct] = React.useState<ProductDto | null>(null);
  const [deleteProduct, setDeleteProduct] = React.useState<ProductDto | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (filter !== 'all') params.set('filter', filter);
      params.set('sort', sort);
      const res = await apiFetch<ProductsResponse>(`/api/products?${params.toString()}`);
      setData(res);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải danh sách tồn kho');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, filter, sort]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const refreshSilently = React.useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (filter !== 'all') params.set('filter', filter);
      params.set('sort', sort);
      const res = await apiFetch<ProductsResponse>(`/api/products?${params.toString()}`);
      setData(res);
    } catch {
      // keep old data
    }
  }, [debouncedSearch, filter, sort]);

  const handleDelete = async () => {
    if (!deleteProduct) return;
    try {
      const res = await apiFetch<{ action: 'deleted' | 'deactivated' }>(
        `/api/products/${deleteProduct.id}`,
        { method: 'DELETE' }
      );
      toast.success(
        res.action === 'deleted'
          ? `Đã xóa sản phẩm ${deleteProduct.name}`
          : `Đã ngừng bán sản phẩm ${deleteProduct.name}`
      );
      await refreshSilently();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể xóa sản phẩm'));
      throw err;
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tồn kho"
        description={
          isAdmin
            ? 'Quản lý sản phẩm, đơn giá, nhập kho và điều chỉnh tồn kho'
            : 'Theo dõi tồn kho sản phẩm (chỉ quản trị viên được chỉnh sửa)'
        }
        actions={
          isAdmin ? (
            <Button size="sm" onClick={() => setProductDialog({ mode: 'create' })}>
              <Plus className="size-4" /> Thêm sản phẩm
            </Button>
          ) : null
        }
      />

      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard
            label="Mặt hàng đang bán"
            value={data.summary.totalTypes}
            icon={<Boxes className="size-4" />}
            tone="teal"
          />
          <SummaryCard
            label="Tổng tồn kho"
            value={data.summary.totalUnits}
            icon={<ArrowDownUp className="size-4" />}
            tone="slate"
          />
          <SummaryCard
            label="Sắp hết hàng"
            value={data.summary.lowStockCount}
            icon={<AlertTriangle className="size-4" />}
            tone="amber"
          />
          <SummaryCard
            label="Hết hàng"
            value={data.summary.outOfStockCount}
            icon={<PackagePlus className="size-4" />}
            tone="rose"
          />
        </div>
      ) : null}

      <Card className="gap-4 py-4">
        <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên hoặc mã SKU..."
              className="pl-9"
              aria-label="Tìm sản phẩm"
            />
          </div>
          <div className="flex gap-2">
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="w-[150px]" aria-label="Lọc tồn kho">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả trạng thái</SelectItem>
                <SelectItem value="low_stock">Sắp hết hàng</SelectItem>
                <SelectItem value="out_of_stock">Hết hàng</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
              <SelectTrigger className="w-[160px]" aria-label="Sắp xếp">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name">Theo tên A-Z</SelectItem>
                <SelectItem value="stock_asc">Tồn kho thấp nhất</SelectItem>
                <SelectItem value="stock_desc">Tồn kho cao nhất</SelectItem>
                <SelectItem value="newest">Mới tạo gần đây</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading && !data ? (
        <Card className="py-0">
          <CardContent className="space-y-3 px-0 py-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5">
                <Skeleton className="h-9 w-40" />
                <Skeleton className="h-9 flex-1" />
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-9 w-24" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : error && !data ? (
        <EmptyState
          icon={AlertTriangle}
          title="Không thể tải tồn kho"
          description={error}
          action={
            <Button onClick={() => void load()}>
              <RotateCcw className="size-4" /> Thử lại
            </Button>
          }
        />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Không tìm thấy sản phẩm"
          description={
            debouncedSearch || filter !== 'all'
              ? 'Thử thay đổi từ khóa hoặc bộ lọc trạng thái.'
              : 'Chưa có sản phẩm nào trong kho.'
          }
          action={
            isAdmin && !debouncedSearch && filter === 'all' ? (
              <Button onClick={() => setProductDialog({ mode: 'create' })}>
                <Plus className="size-4" /> Thêm sản phẩm
              </Button>
            ) : undefined
          }
        />
      ) : data ? (
        <Card className="gap-0 overflow-hidden py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Sản phẩm</TableHead>
                  <TableHead className="text-right">Đơn giá</TableHead>
                  <TableHead className="text-right">Tồn kho</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">Ngưỡng cảnh báo</TableHead>
                  <TableHead className="pr-5 text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((p) => (
                  <TableRow key={p.id} className={!p.isActive ? 'opacity-60' : undefined}>
                    <TableCell className="pl-5 whitespace-normal">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Boxes className="size-4" />
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">
                            {p.name}
                            {!p.isActive ? (
                              <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                Ngừng bán
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-slate-400">SKU {p.sku}</p>
                          {p.note ? (
                            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{p.note}</p>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(p.price)}
                    </TableCell>
                    <TableCell className="text-right text-base font-semibold tabular-nums text-slate-900">
                      {p.stockQuantity}
                    </TableCell>
                    <TableCell>
                      <StockStatusBadge
                        stockQuantity={p.stockQuantity}
                        lowStockThreshold={p.lowStockThreshold}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-slate-600">
                      {p.lowStockThreshold}
                    </TableCell>
                    <TableCell className="pr-5">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="icon-sm" title="Lịch sử kho">
                          <Link href={`/inventory/${p.id}/history`} aria-label={`Lịch sử kho ${p.name}`}>
                            <History className="size-4" />
                          </Link>
                        </Button>
                        {isAdmin ? (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Nhập kho"
                              onClick={() => setImportProduct(p)}
                              aria-label={`Nhập kho ${p.name}`}
                            >
                              <PackagePlus className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Điều chỉnh tồn kho"
                              onClick={() => setAdjustProduct(p)}
                              aria-label={`Điều chỉnh ${p.name}`}
                            >
                              <SlidersHorizontal className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Sửa sản phẩm"
                              onClick={() => setProductDialog({ mode: 'edit', product: p })}
                              aria-label={`Sửa ${p.name}`}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title={p.hasOrders ? 'Ngừng bán' : 'Xóa sản phẩm'}
                              onClick={() => setDeleteProduct(p)}
                              aria-label={`Xóa hoặc ngừng bán ${p.name}`}
                              className="text-slate-400 hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <ProductDialog
        state={productDialog}
        onClose={() => setProductDialog(null)}
        onSaved={() => {
          setProductDialog(null);
          void refreshSilently();
        }}
      />
      <ImportDialog
        product={importProduct}
        onClose={() => setImportProduct(null)}
        onSaved={() => {
          setImportProduct(null);
          void refreshSilently();
        }}
      />
      <AdjustDialog
        product={adjustProduct}
        onClose={() => setAdjustProduct(null)}
        onSaved={() => {
          setAdjustProduct(null);
          void refreshSilently();
        }}
      />
      <ConfirmActionDialog
        open={!!deleteProduct}
        onOpenChange={(open) => {
          if (!open) setDeleteProduct(null);
        }}
        title={
          deleteProduct?.hasOrders
            ? `Ngừng bán sản phẩm ${deleteProduct?.name}?`
            : `Xóa sản phẩm ${deleteProduct?.name}?`
        }
        description={
          deleteProduct?.hasOrders
            ? 'Sản phẩm đã phát sinh đơn hàng nên sẽ được chuyển sang trạng thái ngừng bán, không bị xóa để giữ dữ liệu đơn cũ.'
            : 'Sản phẩm chưa có đơn hàng, sẽ bị xóa khỏi kho. Hành động này không thể hoàn tác.'
        }
        confirmLabel={deleteProduct?.hasOrders ? 'Ngừng bán' : 'Xóa'}
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: 'teal' | 'slate' | 'amber' | 'rose';
}) {
  const toneClass = {
    teal: 'bg-teal-50 text-teal-700',
    slate: 'bg-slate-100 text-slate-600',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
  }[tone];
  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-center justify-between px-4">
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
        </div>
        <div className={`flex size-9 items-center justify-center rounded-lg ${toneClass}`}>
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}

function ProductDialog({
  state,
  onClose,
  onSaved,
}: {
  state: ProductDialogState;
  onClose: () => void;
  onSaved: () => void;
}) {
  const open = !!state;
  const editing = state?.mode === 'edit' ? state.product : null;
  const [sku, setSku] = React.useState('');
  const [name, setName] = React.useState('');
  const [price, setPrice] = React.useState(0);
  const [stock, setStock] = React.useState(0);
  const [threshold, setThreshold] = React.useState(5);
  const [note, setNote] = React.useState('');
  const [isActive, setIsActive] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setFormError('');
    if (editing) {
      setSku(editing.sku);
      setName(editing.name);
      setPrice(editing.price);
      setStock(editing.stockQuantity);
      setThreshold(editing.lowStockThreshold);
      setNote(editing.note);
      setIsActive(editing.isActive);
    } else {
      setSku('');
      setName('');
      setPrice(0);
      setStock(0);
      setThreshold(5);
      setNote('');
      setIsActive(true);
    }
  }, [open, editing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!sku.trim()) return setFormError('Vui lòng nhập mã SKU');
    if (!name.trim()) return setFormError('Vui lòng nhập tên sản phẩm');
    if (!Number.isInteger(price) || price < 0) return setFormError('Đơn giá không hợp lệ');
    if (!editing && (!Number.isInteger(stock) || stock < 0))
      return setFormError('Tồn kho ban đầu không hợp lệ');
    if (!Number.isInteger(threshold) || threshold < 0)
      return setFormError('Ngưỡng cảnh báo không hợp lệ');
    setSubmitting(true);
    try {
      if (editing) {
        await apiFetch(`/api/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            sku: sku.trim(),
            name: name.trim(),
            price,
            lowStockThreshold: threshold,
            note: note.trim(),
            isActive,
          }),
        });
        toast.success(`Đã cập nhật sản phẩm ${name.trim()}`);
      } else {
        await apiFetch('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim(),
            name: name.trim(),
            price,
            stockQuantity: stock,
            lowStockThreshold: threshold,
            note: note.trim(),
            isActive,
          }),
        });
        toast.success(`Đã thêm sản phẩm ${name.trim()}`);
      }
      onSaved();
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể lưu sản phẩm');
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Sửa sản phẩm' : 'Thêm sản phẩm mới'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Thay đổi đơn giá chỉ ảnh hưởng đơn tạo mới, đơn cũ giữ giá đã lưu.'
              : 'Tạo sản phẩm mới trong kho. Tồn kho ban đầu sẽ được ghi nhận vào lịch sử kho.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="product-sku">Mã SKU *</Label>
              <Input
                id="product-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="VD: SP001"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-threshold">Ngưỡng cảnh báo *</Label>
              <Input
                id="product-threshold"
                type="number"
                min={0}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="product-name">Tên sản phẩm *</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nhập tên sản phẩm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="product-price">Đơn giá (VND) *</Label>
              <MoneyInput id="product-price" value={price} onChange={setPrice} />
            </div>
            {editing ? (
              <div className="space-y-2">
                <Label>Trạng thái bán</Label>
                <Select
                  value={isActive ? 'active' : 'inactive'}
                  onValueChange={(v) => setIsActive(v === 'active')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Đang bán</SelectItem>
                    <SelectItem value="inactive">Ngừng bán</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="product-stock">Tồn kho ban đầu *</Label>
                <Input
                  id="product-stock"
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(Number(e.target.value))}
                />
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="product-note">Ghi chú</Label>
            <Textarea
              id="product-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú thêm về sản phẩm (không bắt buộc)"
            />
          </div>
          {formError ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Thêm sản phẩm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({
  product,
  onClose,
  onSaved,
}: {
  product: ProductDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [quantity, setQuantity] = React.useState(1);
  const [note, setNote] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (product) {
      setQuantity(1);
      setNote('');
      setError('');
    }
  }, [product]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError('Số lượng nhập phải là số nguyên lớn hơn 0');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/products/${product.id}/import`, {
        method: 'POST',
        body: JSON.stringify({ quantity, note: note.trim() }),
      });
      toast.success(`Đã nhập ${quantity} ${product.name} vào kho`);
      onSaved();
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể nhập kho');
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nhập kho</DialogTitle>
          <DialogDescription>
            {product ? `${product.name} (SKU ${product.sku}) · Tồn hiện tại ${product.stockQuantity}` : ''}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="import-quantity">Số lượng nhập *</Label>
            <Input
              id="import-quantity"
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="import-note">Ghi chú</Label>
            <Textarea
              id="import-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Nhập lô hàng tháng 12"
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang lưu...' : 'Nhập kho'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({
  product,
  onClose,
  onSaved,
}: {
  product: ProductDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = React.useState<'set' | 'delta'>('set');
  const [value, setValue] = React.useState(0);
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (product) {
      setMode('set');
      setValue(product.stockQuantity);
      setReason('');
      setError('');
    }
  }, [product]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    if (!Number.isInteger(value)) {
      setError('Giá trị phải là số nguyên');
      return;
    }
    if (mode === 'delta' && value === 0) {
      setError('Độ chênh lệch phải khác 0');
      return;
    }
    if (mode === 'set' && value < 0) {
      setError('Tồn kho mới không được âm');
      return;
    }
    if (!reason.trim()) {
      setError('Vui lòng nhập lý do điều chỉnh tồn kho');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/products/${product.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ mode, value, reason: reason.trim() }),
      });
      toast.success(`Đã điều chỉnh tồn kho ${product.name}`);
      onSaved();
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể điều chỉnh tồn kho');
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Điều chỉnh tồn kho</DialogTitle>
          <DialogDescription>
            {product ? `${product.name} (SKU ${product.sku}) · Tồn hiện tại ${product.stockQuantity}` : ''}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Kiểu điều chỉnh</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as 'set' | 'delta')}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="set">Đặt tồn kho thành số mới</SelectItem>
                <SelectItem value="delta">Cộng/trừ theo độ chênh lệch</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="adjust-value">
              {mode === 'set' ? 'Tồn kho mới *' : 'Độ chênh lệch (+ nhập thêm / - giảm bớt) *'}
            </Label>
            <Input
              id="adjust-value"
              type="number"
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adjust-reason">Lý do điều chỉnh *</Label>
            <Textarea
              id="adjust-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Kiểm kê cuối tháng"
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang lưu...' : 'Xác nhận điều chỉnh'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
