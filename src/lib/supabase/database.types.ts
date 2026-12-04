
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "account_access": {
                  Row: {
                    "account_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"user_id": string
                  }
                  Update: {
                    "account_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_access_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "account_access_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"accounts": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_default": boolean,"name": string,"opening_balance": number,"sort_order": number,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name": string,"opening_balance"?: number,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name"?: string,"opening_balance"?: number,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "accounts_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "code": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_system": boolean,"kind": string,"name": string,"report_group": string,"sort_order": number,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"kind": string,"name": string,"report_group": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"kind"?: string,"name"?: string,"report_group"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "categories_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"change_requests": {
                  Row: {
                    "decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"entry_id": string | null,"entry_kind": string,"entry_version": number | null,"id": string,"proposed_changes": Json | null,"reason": string,"request_type": string,"requested_at": string,"requested_by": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"entry_id"?: string | null,"entry_kind": string,"entry_version"?: number | null,"id": string,"proposed_changes"?: Json | null,"reason": string,"request_type": string,"requested_at"?: string,"requested_by": string,"status"?: string
                  }
                  Update: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"entry_id"?: string | null,"entry_kind"?: string,"entry_version"?: number | null,"id"?: string,"proposed_changes"?: Json | null,"reason"?: string,"request_type"?: string,"requested_at"?: string,"requested_by"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "change_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "change_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"company_profile": {
                  Row: {
                    "address": string,"created_at": string,"created_by": string | null,"email": string | null,"id": boolean,"logo_data_url": string | null,"name": string,"phone": string | null,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: boolean,"logo_data_url"?: string | null,"name": string,"phone"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "address"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: boolean,"logo_data_url"?: string | null,"name"?: string,"phone"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "company_profile_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "company_profile_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "address": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"note": string | null,"phone": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"note"?: string | null,"phone": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "address"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"note"?: string | null,"phone"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "customers_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"employee_incentive_rates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"effective_from": string | null,"employee_id": string,"id": string,"rate": number,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from"?: string | null,"employee_id": string,"id"?: string,"rate": number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"effective_from"?: string | null,"employee_id"?: string,"id"?: string,"rate"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "employee_incentive_rates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "employee_incentive_rates_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employee_incentive_rates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"note": string | null,"profile_id": string | null,"sales_subcategory_id": string | null,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"note"?: string | null,"profile_id"?: string | null,"sales_subcategory_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"note"?: string | null,"profile_id"?: string | null,"sales_subcategory_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "employees_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "employees_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "employees_sales_subcategory_id_fkey"
      columns: ["sales_subcategory_id"]
isOneToOne: false
      referencedRelation: "subcategories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "employees_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"inflows": {
                  Row: {
                    "account_id": string,"amount": number,"category_id": string,"created_at": string,"created_by": string | null,"entry_date": string,"id": string,"is_in_out_total": boolean,"kind": string,"note": string | null,"sort_at": string,"subcategory_id": string,"updated_at": string,"updated_by": string | null,"version": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"category_id": string,"created_at"?: string,"created_by"?: string | null,"entry_date": string,"id": string,"is_in_out_total"?: boolean,"kind"?: string,"note"?: string | null,"sort_at"?: string,"subcategory_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"entry_date"?: string,"id"?: string,"is_in_out_total"?: boolean,"kind"?: string,"note"?: string | null,"sort_at"?: string,"subcategory_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inflows_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inflows_category_kind_fkey"
      columns: ["category_id","kind"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","kind"]
    },{
      foreignKeyName: "inflows_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "inflows_subcategory_fkey"
      columns: ["subcategory_id","category_id"]
isOneToOne: false
      referencedRelation: "subcategories"
      referencedColumns: ["id","category_id"]
    },{
      foreignKeyName: "inflows_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "inflows_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"invoice_counters": {
                  Row: {
                    "created_at": string,"created_by": string | null,"last_value": number,"period": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"last_value": number,"period": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"last_value"?: number,"period"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_counters_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoice_counters_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string,"invoice_id": string,"line_total": number,"position": number,"quantity": number,"unit": string | null,"unit_price": number,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description": string,"invoice_id": string,"line_total": number,"position": number,"quantity": number,"unit"?: string | null,"unit_price": number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string,"invoice_id"?: string,"line_total"?: number,"position"?: number,"quantity"?: number,"unit"?: string | null,"unit_price"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_items_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "company_address": string,"company_name": string,"company_phone": string | null,"created_at": string,"created_by": string | null,"customer_address": string,"customer_id": string,"customer_name": string,"customer_phone": string,"discount_amount": number,"discount_enabled": boolean,"discount_input": number | null,"discount_percent": number | null,"discount_type": string | null,"due_date": string,"grand_total": number,"id": string,"invoice_date": string,"note": string | null,"number": string,"paid_at": string | null,"paid_by": string | null,"paid_on": string | null,"shipping_amount": number,"shipping_enabled": boolean,"signed_by": string,"signer_name": string,"status": string,"subtotal": number,"tax_amount": number,"tax_base": number,"tax_enabled": boolean,"tax_rate": number,"updated_at": string,"updated_by": string | null,"version": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_address": string,"company_name": string,"company_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_address": string,"customer_id": string,"customer_name": string,"customer_phone": string,"discount_amount"?: number,"discount_enabled"?: boolean,"discount_input"?: number | null,"discount_percent"?: number | null,"discount_type"?: string | null,"due_date": string,"grand_total": number,"id": string,"invoice_date": string,"note"?: string | null,"number": string,"paid_at"?: string | null,"paid_by"?: string | null,"paid_on"?: string | null,"shipping_amount"?: number,"shipping_enabled"?: boolean,"signed_by": string,"signer_name": string,"status"?: string,"subtotal": number,"tax_amount"?: number,"tax_base": number,"tax_enabled"?: boolean,"tax_rate"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "company_address"?: string,"company_name"?: string,"company_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_address"?: string,"customer_id"?: string,"customer_name"?: string,"customer_phone"?: string,"discount_amount"?: number,"discount_enabled"?: boolean,"discount_input"?: number | null,"discount_percent"?: number | null,"discount_type"?: string | null,"due_date"?: string,"grand_total"?: number,"id"?: string,"invoice_date"?: string,"note"?: string | null,"number"?: string,"paid_at"?: string | null,"paid_by"?: string | null,"paid_on"?: string | null,"shipping_amount"?: number,"shipping_enabled"?: boolean,"signed_by"?: string,"signer_name"?: string,"status"?: string,"subtotal"?: number,"tax_amount"?: number,"tax_base"?: number,"tax_enabled"?: boolean,"tax_rate"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_paid_by_fkey"
      columns: ["paid_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoices_signed_by_fkey"
      columns: ["signed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoices_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "invoices_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"items": {
                  Row: {
                    "code": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_system": boolean,"name": string,"sort_order": number,"subcategory_id": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name": string,"sort_order"?: number,"subcategory_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name"?: string,"sort_order"?: number,"subcategory_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "items_subcategory_id_fkey"
      columns: ["subcategory_id"]
isOneToOne: false
      referencedRelation: "subcategories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "items_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"manager_signatures": {
                  Row: {
                    "created_at": string,"created_by": string | null,"image_data_url": string,"updated_at": string,"updated_by": string | null,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"image_data_url": string,"updated_at"?: string,"updated_by"?: string | null,"user_id": string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"image_data_url"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "manager_signatures_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "manager_signatures_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "manager_signatures_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"outflow_lines": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"id": string,"item_id": string,"line_no": number,"outflow_id": string,"subcategory_id": string,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"item_id": string,"line_no": number,"outflow_id": string,"subcategory_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"item_id"?: string,"line_no"?: number,"outflow_id"?: string,"subcategory_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "outflow_lines_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "outflow_lines_item_fkey"
      columns: ["item_id","subcategory_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","subcategory_id"]
    },{
      foreignKeyName: "outflow_lines_outflow_id_fkey"
      columns: ["outflow_id"]
isOneToOne: false
      referencedRelation: "outflows"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outflow_lines_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"outflows": {
                  Row: {
                    "account_id": string,"amount": number,"category_id": string,"created_at": string,"created_by": string | null,"employee_id": string | null,"entry_date": string,"id": string,"is_in_out": boolean,"item_id": string | null,"kind": string,"note": string | null,"sort_at": string,"subcategory_id": string,"updated_at": string,"updated_by": string | null,"version": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"category_id": string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string | null,"entry_date": string,"id": string,"is_in_out"?: boolean,"item_id"?: string | null,"kind"?: string,"note"?: string | null,"sort_at"?: string,"subcategory_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"employee_id"?: string | null,"entry_date"?: string,"id"?: string,"is_in_out"?: boolean,"item_id"?: string | null,"kind"?: string,"note"?: string | null,"sort_at"?: string,"subcategory_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "outflows_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outflows_category_kind_fkey"
      columns: ["category_id","kind"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","kind"]
    },{
      foreignKeyName: "outflows_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "outflows_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: false
      referencedRelation: "employees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outflows_item_fkey"
      columns: ["item_id","subcategory_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","subcategory_id"]
    },{
      foreignKeyName: "outflows_subcategory_fkey"
      columns: ["subcategory_id","category_id"]
isOneToOne: false
      referencedRelation: "subcategories"
      referencedColumns: ["id","category_id"]
    },{
      foreignKeyName: "outflows_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "outflows_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"email": string | null,"is_active": boolean,"name": string,"note": string | null,"password_changed_at": string | null,"phone_number": string | null,"role": string,"signs_invoices": boolean,"updated_at": string,"updated_by": string | null,"user_id": string,"username": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"is_active"?: boolean,"name": string,"note"?: string | null,"password_changed_at"?: string | null,"phone_number"?: string | null,"role": string,"signs_invoices"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"user_id": string,"username": string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"is_active"?: boolean,"name"?: string,"note"?: string | null,"password_changed_at"?: string | null,"phone_number"?: string | null,"role"?: string,"signs_invoices"?: boolean,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string,"username"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "profiles_deleted_by_fkey"
      columns: ["deleted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "profiles_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"subcategories": {
                  Row: {
                    "category_id": string,"code": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_system": boolean,"name": string,"per_employee": boolean,"sort_order": number,"updated_at": string,"updated_by": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name": string,"per_employee"?: boolean,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Update: {
                    "category_id"?: string,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_system"?: boolean,"name"?: string,"per_employee"?: boolean,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "subcategories_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subcategories_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "subcategories_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"transfers": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"destination_account_id": string,"entry_date": string,"id": string,"note": string | null,"sort_at": string,"source_account_id": string,"updated_at": string,"updated_by": string | null,"version": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"destination_account_id": string,"entry_date": string,"id": string,"note"?: string | null,"sort_at"?: string,"source_account_id": string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"destination_account_id"?: string,"entry_date"?: string,"id"?: string,"note"?: string | null,"sort_at"?: string,"source_account_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"version"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "transfers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "transfers_destination_account_id_fkey"
      columns: ["destination_account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transfers_source_account_id_fkey"
      columns: ["source_account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transfers_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "transfers_voided_by_fkey"
      columns: ["voided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Views: {
            "change_request_list": {
                  Row: {
                    "decided_at": string | null,"decided_by": string | null,"decided_by_name": string | null,"decision_note": string | null,"entry_account_id": string | null,"entry_account_name": string | null,"entry_amount": number | null,"entry_category_id": string | null,"entry_category_name": string | null,"entry_counter_account_id": string | null,"entry_counter_account_name": string | null,"entry_current_version": number | null,"entry_date": string | null,"entry_employee_id": string | null,"entry_employee_name": string | null,"entry_id": string | null,"entry_is_in_out": boolean | null,"entry_item_code": string | null,"entry_item_id": string | null,"entry_item_name": string | null,"entry_kind": string,"entry_line_count": number | null,"entry_lines": Json | null,"entry_note": string | null,"entry_subcategory_id": string | null,"entry_subcategory_name": string | null,"entry_version": number | null,"entry_voided_at": string | null,"id": string,"proposed_changes": Json | null,"proposed_lines": Json | null,"reason": string,"request_type": string,"requested_at": string,"requested_by": string,"requested_by_name": string,"status": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "change_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "change_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"entry_list": {
                  Row: {
                    "account_id": string | null,"account_name": string | null,"amount": number | null,"category_code": string | null,"category_id": string | null,"category_name": string | null,"counter_account_id": string | null,"counter_account_name": string | null,"created_at": string | null,"created_by": string | null,"created_by_name": string | null,"employee_id": string | null,"employee_name": string | null,"entry_date": string | null,"has_pending_request": boolean | null,"id": string | null,"is_in_out": boolean | null,"is_in_out_total": boolean | null,"item_code": string | null,"item_id": string | null,"item_name": string | null,"kind": string | null,"line_count": number | null,"lines": Json | null,"note": string | null,"sales_by": string | null,"sort_at": string | null,"subcategory_code": string | null,"subcategory_id": string | null,"subcategory_name": string | null,"updated_at": string | null,"updated_by": string | null,"updated_by_name": string | null,"version": number | null,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "admin_clear_password_changed":
{ Args: { "p_actor": string,"p_user_id": string }; Returns: undefined
                           },
"admin_create_profile":
{ Args: { "p_account_ids": (string)[],"p_actor": string,"p_email": string,"p_name": string,"p_note": string,"p_phone_number": string,"p_role": string,"p_signs_invoices"?: boolean,"p_user_id": string,"p_username": string }; Returns: Json
                           },
"admin_delete_profile":
{ Args: { "p_actor": string,"p_expected_version"?: number,"p_user_id": string }; Returns: Json
                           },
"admin_reset_data":
{ Args: { "p_actor": string,"p_mode": string }; Returns: Json
                           },
"admin_set_active":
{ Args: { "p_active": boolean,"p_actor": string,"p_user_id": string }; Returns: Json
                           },
"admin_update_profile":
{ Args: { "p_account_ids": (string)[],"p_actor": string,"p_email": string,"p_expected_version": number,"p_name": string,"p_note": string,"p_phone_number": string,"p_role": string,"p_signs_invoices"?: boolean,"p_user_id": string,"p_username": string }; Returns: Json
                           },
"cancel_change_request":
{ Args: { "p_id": string }; Returns: Json
                           },
"create_inflow":
{ Args: { "p_account_id": string,"p_amount": number,"p_category_id": string,"p_entry_date": string,"p_id": string,"p_note"?: string,"p_subcategory_id": string }; Returns: Json
                           },
"create_outflow":
{ Args: { "p_account_id": string,"p_amount": number,"p_category_id": string,"p_employee_id"?: string,"p_entry_date": string,"p_id": string,"p_is_in_out"?: boolean,"p_item_id"?: string,"p_lines"?: Json,"p_note"?: string,"p_subcategory_id": string }; Returns: Json
                           },
"create_transfer":
{ Args: { "p_amount": number,"p_destination_account_id": string,"p_entry_date": string,"p_id": string,"p_note"?: string,"p_source_account_id": string }; Returns: Json
                           },
"decide_change_request":
{ Args: { "p_approve": boolean,"p_id": string,"p_note"?: string }; Returns: Json
                           },
"delete_account":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_category":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_customer":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_employee":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_item":
{ Args: { "p_id": string }; Returns: undefined
                           },
"delete_signature":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delete_subcategory":
{ Args: { "p_id": string }; Returns: undefined
                           },
"get_account_balances":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_cash_book":
{ Args: { "p_account_id": string,"p_from": string,"p_include_voided"?: boolean,"p_to": string }; Returns: Json
                           },
"get_customer":
{ Args: { "p_id": string }; Returns: Json
                           },
"get_dashboard":
{ Args: { "p_from": string,"p_prev_from"?: string,"p_prev_to"?: string,"p_to": string }; Returns: Json
                           },
"get_dashboard_focus":
{ Args: { "p_category_id": string,"p_from": string,"p_item_id"?: string,"p_kind": string,"p_prev_from"?: string,"p_prev_to"?: string,"p_subcategory_id"?: string,"p_to": string }; Returns: Json
                           },
"get_entry_history":
{ Args: { "p_id": string,"p_kind": string }; Returns: Json
                           },
"get_full_backup":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_invoice":
{ Args: { "p_id": string }; Returns: Json
                           },
"get_invoice_settings":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_kas_report":
{ Args: { "p_account_id"?: string,"p_from": string,"p_granularity": string,"p_to": string }; Returns: Json
                           },
"get_my_context":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_reference_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_report_data":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"get_signature":
{ Args: { "p_user_id": string }; Returns: string
                           },
"get_today_summary":
{ Args: { "p_account_id": string }; Returns: Json
                           },
"list_accounts_admin":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_categories_admin":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_customers":
{ Args: { "p_include_archived"?: boolean }; Returns: Json
                           },
"list_employees_admin":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_invoices":
{ Args: { "p_cursor"?: Json,"p_customer_id"?: string,"p_from"?: string,"p_limit"?: number,"p_search"?: string,"p_sort"?: string,"p_status"?: string,"p_to"?: string }; Returns: Json
                           },
"list_users_admin":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mark_invoice_paid":
{ Args: { "p_expected_version": number,"p_id": string,"p_paid_on"?: string }; Returns: Json
                           },
"mark_password_changed":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"restore_entry":
{ Args: { "p_expected_version": number,"p_id": string,"p_kind": string }; Returns: Json
                           },
"save_account":
{ Args: { "p_expected_version": number,"p_id": string,"p_is_active"?: boolean,"p_name": string,"p_opening_balance"?: number,"p_sort_order"?: number }; Returns: Json
                           },
"save_category":
{ Args: { "p_expected_version": number,"p_id": string,"p_is_active"?: boolean,"p_kind": string,"p_name": string,"p_report_group"?: string,"p_sort_order"?: number }; Returns: Json
                           },
"save_company_profile":
{ Args: { "p_address": string,"p_email"?: string,"p_expected_version": number,"p_logo_data_url"?: string,"p_name": string,"p_phone"?: string }; Returns: Json
                           },
"save_customer":
{ Args: { "p_address": string,"p_expected_version": number,"p_id": string,"p_name": string,"p_note"?: string,"p_phone": string }; Returns: Json
                           },
"save_employee":
{ Args: { "p_clear_sales_link"?: boolean,"p_expected_version": number,"p_id": string,"p_incentive_rate"?: number,"p_is_active"?: boolean,"p_name": string,"p_note"?: string,"p_profile_id"?: string,"p_sales_subcategory_id"?: string }; Returns: Json
                           },
"save_invoice":
{ Args: { "p_expected_version": number,"p_header": Json,"p_id": string,"p_items": Json }; Returns: Json
                           },
"save_item":
{ Args: { "p_expected_version": number,"p_id": string,"p_is_active"?: boolean,"p_name": string,"p_sort_order"?: number,"p_subcategory_id": string }; Returns: Json
                           },
"save_signature":
{ Args: { "p_image_data_url": string }; Returns: Json
                           },
"save_subcategory":
{ Args: { "p_category_id": string,"p_expected_version": number,"p_id": string,"p_is_active"?: boolean,"p_name": string,"p_per_employee"?: boolean,"p_sort_order"?: number }; Returns: Json
                           },
"set_account_access":
{ Args: { "p_account_ids": (string)[],"p_user_id": string }; Returns: Json
                           },
"set_customer_active":
{ Args: { "p_active": boolean,"p_id": string }; Returns: Json
                           },
"set_default_account":
{ Args: { "p_id": string }; Returns: Json
                           },
"submit_change_request":
{ Args: { "p_entry_id": string,"p_entry_kind": string,"p_id": string,"p_proposed_changes": Json,"p_reason": string,"p_request_type": string }; Returns: Json
                           },
"unmark_invoice_paid":
{ Args: { "p_expected_version": number,"p_id": string }; Returns: Json
                           },
"update_inflow":
{ Args: { "p_account_id": string,"p_amount": number,"p_category_id": string,"p_entry_date": string,"p_expected_version": number,"p_id": string,"p_note"?: string,"p_subcategory_id": string }; Returns: Json
                           },
"update_outflow":
{ Args: { "p_account_id": string,"p_amount": number,"p_category_id": string,"p_employee_id"?: string,"p_entry_date": string,"p_expected_version": number,"p_id": string,"p_is_in_out"?: boolean,"p_item_id"?: string,"p_lines"?: Json,"p_note"?: string,"p_subcategory_id": string }; Returns: Json
                           },
"update_transfer":
{ Args: { "p_amount": number,"p_destination_account_id": string,"p_entry_date": string,"p_expected_version": number,"p_id": string,"p_note"?: string,"p_source_account_id": string }; Returns: Json
                           },
"void_entry":
{ Args: { "p_expected_version": number,"p_id": string,"p_kind": string,"p_reason": string }; Returns: Json
                           },
"void_invoice":
{ Args: { "p_expected_version": number,"p_id": string,"p_reason": string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
