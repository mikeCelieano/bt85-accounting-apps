insert into public.categories (kind, name, code, report_group, is_system, sort_order)
values
  ('inflow', 'Pendapatan', 'REVENUE', 'revenue', true, 10),
  ('inflow', 'Sales TO', 'SALES_TO', 'revenue', true, 20),
  ('outflow', 'Pembelian', 'PURCHASE', 'cogs', true, 10),
  ('outflow', 'Operasional', 'OPERATIONAL', 'opex', true, 20);

insert into public.subcategories (category_id, name, code, is_system, sort_order)
select c.id, 'In-Out', 'IN_OUT', true, 900
  from public.categories c
 where c.code = 'REVENUE';
