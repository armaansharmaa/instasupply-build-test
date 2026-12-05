
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "deliveries": {
                  Row: {
                    "assigned_at": string | null,"cancelled_at": string | null,"created_at": string,"customer_first_name": string,"customer_id": string,"delivered_at": string | null,"driver_first_name": string | null,"driver_id": string | null,"dropoff_address": string,"dropoff_lat": number,"dropoff_lng": number,"id": string,"items_summary": NonNullable<Json>,"notes": string | null,"order_id": string,"order_short_code": string,"picked_up_at": string | null,"pickup_address": string,"pickup_lat": number,"pickup_lng": number,"pickup_name": string,"status": Database["public"]['Enums']["delivery_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"customer_first_name": string,"customer_id": string,"delivered_at"?: string | null,"driver_first_name"?: string | null,"driver_id"?: string | null,"dropoff_address": string,"dropoff_lat": number,"dropoff_lng": number,"id"?: string,"items_summary": NonNullable<Json>,"notes"?: string | null,"order_id": string,"order_short_code": string,"picked_up_at"?: string | null,"pickup_address": string,"pickup_lat": number,"pickup_lng": number,"pickup_name": string,"status"?: Database["public"]['Enums']["delivery_status"],"updated_at"?: string
                  }
                  Update: {
                    "assigned_at"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"customer_first_name"?: string,"customer_id"?: string,"delivered_at"?: string | null,"driver_first_name"?: string | null,"driver_id"?: string | null,"dropoff_address"?: string,"dropoff_lat"?: number,"dropoff_lng"?: number,"id"?: string,"items_summary"?: NonNullable<Json>,"notes"?: string | null,"order_id"?: string,"order_short_code"?: string,"picked_up_at"?: string | null,"pickup_address"?: string,"pickup_lat"?: number,"pickup_lng"?: number,"pickup_name"?: string,"status"?: Database["public"]['Enums']["delivery_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deliveries_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deliveries_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deliveries_order_id_fkey"
      columns: ["order_id"]
isOneToOne: true
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"depots": {
                  Row: {
                    "address": string,"id": string,"lat": number,"lng": number,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"id"?: string,"lat": number,"lng": number,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string,"id"?: string,"lat"?: number,"lng"?: number,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"driver_locations": {
                  Row: {
                    "accuracy_m": number | null,"delivery_id": string,"driver_id": string,"heading": number | null,"lat": number,"lng": number,"recorded_at": string,"speed_mps": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"delivery_id": string,"driver_id": string,"heading"?: number | null,"lat": number,"lng": number,"recorded_at"?: string,"speed_mps"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "accuracy_m"?: number | null,"delivery_id"?: string,"driver_id"?: string,"heading"?: number | null,"lat"?: number,"lng"?: number,"recorded_at"?: string,"speed_mps"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_locations_delivery_id_fkey"
      columns: ["delivery_id"]
isOneToOne: true
      referencedRelation: "deliveries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "driver_locations_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"driver_state": {
                  Row: {
                    "driver_id": string,"is_online": boolean,"updated_at": string,"vehicle_label": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "driver_id": string,"is_online"?: boolean,"updated_at"?: string,"vehicle_label"?: string | null
                  }
                  Update: {
                    "driver_id"?: string,"is_online"?: boolean,"updated_at"?: string,"vehicle_label"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "driver_state_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "id": string,"line_total_cents": number | null,"name_snapshot": string,"order_id": string,"product_id": string,"quantity": number,"unit_price_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"line_total_cents"?: never,"name_snapshot": string,"order_id": string,"product_id": string,"quantity": number,"unit_price_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "id"?: string,"line_total_cents"?: never,"name_snapshot"?: string,"order_id"?: string,"product_id"?: string,"quantity"?: number,"unit_price_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"currency": string,"customer_id": string,"delivered_at": string | null,"delivery_fee_cents": number,"dropoff_address": string,"dropoff_lat": number,"dropoff_lng": number,"id": string,"idempotency_key": string,"last_payment_error": string | null,"notes": string | null,"paid_at": string | null,"payment_status": Database["public"]['Enums']["payment_status"],"refund_attempt": number,"refunded_amount_cents": number,"short_code": string,"status": Database["public"]['Enums']["order_status"],"stripe_payment_intent_id": string | null,"stripe_refund_id": string | null,"subtotal_cents": number,"tax_cents": number,"total_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"currency"?: string,"customer_id": string,"delivered_at"?: string | null,"delivery_fee_cents": number,"dropoff_address": string,"dropoff_lat": number,"dropoff_lng": number,"id"?: string,"idempotency_key": string,"last_payment_error"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"payment_status"?: Database["public"]['Enums']["payment_status"],"refund_attempt"?: number,"refunded_amount_cents"?: number,"short_code"?: string,"status"?: Database["public"]['Enums']["order_status"],"stripe_payment_intent_id"?: string | null,"stripe_refund_id"?: string | null,"subtotal_cents": number,"tax_cents": number,"total_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"currency"?: string,"customer_id"?: string,"delivered_at"?: string | null,"delivery_fee_cents"?: number,"dropoff_address"?: string,"dropoff_lat"?: number,"dropoff_lng"?: number,"id"?: string,"idempotency_key"?: string,"last_payment_error"?: string | null,"notes"?: string | null,"paid_at"?: string | null,"payment_status"?: Database["public"]['Enums']["payment_status"],"refund_attempt"?: number,"refunded_amount_cents"?: number,"short_code"?: string,"status"?: Database["public"]['Enums']["order_status"],"stripe_payment_intent_id"?: string | null,"stripe_refund_id"?: string | null,"subtotal_cents"?: number,"tax_cents"?: number,"total_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "category": string,"description": string | null,"icon": string,"id": string,"is_active": boolean,"name": string,"price_cents": number,"sku": string,"sort_order": number,"tile_color": string,"unit_label": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"description"?: string | null,"icon": string,"id"?: string,"is_active"?: boolean,"name": string,"price_cents": number,"sku": string,"sort_order"?: number,"tile_color": string,"unit_label": string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"description"?: string | null,"icon"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"price_cents"?: number,"sku"?: string,"sort_order"?: number,"tile_color"?: string,"unit_label"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string | null,"id": string,"phone": string | null,"role": Database["public"]['Enums']["user_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string | null,"id": string,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string | null,"id"?: string,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "device_token": string | null,"platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "device_token"?: string | null,"platform": string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "device_token"?: string | null,"platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "driver_advance_delivery":
{ Args: { "p_delivery": string,"p_to": Database["public"]['Enums']["delivery_status"] }; Returns: {
              "assigned_at": string | null,
"cancelled_at": string | null,
"created_at": string,
"customer_first_name": string,
"customer_id": string,
"delivered_at": string | null,
"driver_first_name": string | null,
"driver_id": string | null,
"dropoff_address": string,
"dropoff_lat": number,
"dropoff_lng": number,
"id": string,
"items_summary": NonNullable<Json>,
"notes": string | null,
"order_id": string,
"order_short_code": string,
"picked_up_at": string | null,
"pickup_address": string,
"pickup_lat": number,
"pickup_lng": number,
"pickup_name": string,
"status": Database["public"]['Enums']["delivery_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "deliveries"
        isOneToOne: true
        isSetofReturn: false
      } },
"register_push_token":
{ Args: { "p_device_token"?: string,"p_platform": string,"p_token": string }; Returns: undefined
                           },
"session_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"set_driver_online":
{ Args: { "p_online": boolean }; Returns: {
              "driver_id": string,
"is_online": boolean,
"updated_at": string,
"vehicle_label": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "driver_state"
        isOneToOne: true
        isSetofReturn: false
      } },
"srv_assign_delivery":
{ Args: { "p_order": string }; Returns: undefined
                           },
"srv_attach_payment_intent":
{ Args: { "p_order": string,"p_pi": string }; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"delivered_at": string | null,
"delivery_fee_cents": number,
"dropoff_address": string,
"dropoff_lat": number,
"dropoff_lng": number,
"id": string,
"idempotency_key": string,
"last_payment_error": string | null,
"notes": string | null,
"paid_at": string | null,
"payment_status": Database["public"]['Enums']["payment_status"],
"refund_attempt": number,
"refunded_amount_cents": number,
"short_code": string,
"status": Database["public"]['Enums']["order_status"],
"stripe_payment_intent_id": string | null,
"stripe_refund_id": string | null,
"subtotal_cents": number,
"tax_cents": number,
"total_cents": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"srv_begin_otp_attempt":
{ Args: { "p_challenge": string,"p_session": string,"p_user": string }; Returns: {
              "attempts_left": number,"phone": string,"purpose": string
            }[]
                           },
"srv_begin_stripe_event":
{ Args: { "p_id": string,"p_pi": string,"p_type": string }; Returns: boolean
                           },
"srv_bump_refund_attempt":
{ Args: { "p_order": string }; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"delivered_at": string | null,
"delivery_fee_cents": number,
"dropoff_address": string,
"dropoff_lat": number,
"dropoff_lng": number,
"id": string,
"idempotency_key": string,
"last_payment_error": string | null,
"notes": string | null,
"paid_at": string | null,
"payment_status": Database["public"]['Enums']["payment_status"],
"refund_attempt": number,
"refunded_amount_cents": number,
"short_code": string,
"status": Database["public"]['Enums']["order_status"],
"stripe_payment_intent_id": string | null,
"stripe_refund_id": string | null,
"subtotal_cents": number,
"tax_cents": number,
"total_cents": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"srv_claim_orphan_pi":
{ Args: { "p_amount": number,"p_currency": string,"p_customer": string,"p_order": string,"p_pi": string }; Returns: boolean
                           },
"srv_complete_otp_challenge":
{ Args: { "p_challenge": string,"p_session": string }; Returns: Database["public"]['Enums']["user_role"]
                           },
"srv_confirm_payment":
{ Args: { "p_amount": number,"p_currency": string,"p_event": string,"p_order_id_meta": string,"p_pi": string }; Returns: string
                           },
"srv_create_otp_challenge":
{ Args: { "p_phone": string,"p_purpose": string,"p_session": string,"p_user": string }; Returns: unknown
                          SetofOptions: {
        from: "*"
        to: "otp_challenges"
        isOneToOne: true
        isSetofReturn: false
      } },
"srv_create_pending_order":
{ Args: { "p_address": string,"p_customer": string,"p_fee": number,"p_idem": string,"p_items": Json,"p_lat": number,"p_lng": number,"p_notes": string,"p_tax_rate_bp": number }; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"delivered_at": string | null,
"delivery_fee_cents": number,
"dropoff_address": string,
"dropoff_lat": number,
"dropoff_lng": number,
"id": string,
"idempotency_key": string,
"last_payment_error": string | null,
"notes": string | null,
"paid_at": string | null,
"payment_status": Database["public"]['Enums']["payment_status"],
"refund_attempt": number,
"refunded_amount_cents": number,
"short_code": string,
"status": Database["public"]['Enums']["order_status"],
"stripe_payment_intent_id": string | null,
"stripe_refund_id": string | null,
"subtotal_cents": number,
"tax_cents": number,
"total_cents": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: true
        isSetofReturn: false
      } },
"srv_delete_push_token":
{ Args: { "p_token": string,"p_user": string }; Returns: undefined
                           },
"srv_finish_stripe_event":
{ Args: { "p_error"?: string,"p_id": string }; Returns: undefined
                           },
"srv_mark_orphan_swept":
{ Args: { "p_order": string }; Returns: undefined
                           },
"srv_mark_refund":
{ Args: { "p_amount": number,"p_pi": string,"p_refund_id": string,"p_status": string }; Returns: undefined
                           },
"srv_mark_voided":
{ Args: { "p_pi": string }; Returns: undefined
                           },
"srv_outbox_claim":
{ Args: { "p_id"?: number,"p_limit": number }; Returns: Json[]
                           },
"srv_outbox_finish_receipt":
{ Args: { "p_error"?: string,"p_ticket": string }; Returns: undefined
                           },
"srv_outbox_mark_failed":
{ Args: { "p_error": string,"p_id": number,"p_no_tokens"?: boolean }; Returns: undefined
                           },
"srv_outbox_mark_sent":
{ Args: { "p_complete"?: boolean,"p_id": number,"p_tickets": Json }; Returns: undefined
                           },
"srv_outbox_mark_skipped":
{ Args: { "p_id": number }; Returns: undefined
                           },
"srv_outbox_pending_receipts":
{ Args: { "p_limit": number }; Returns: Json[]
                           },
"srv_reconcile_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "cancel_reason": string | null,
"cancelled_at": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"delivered_at": string | null,
"delivery_fee_cents": number,
"dropoff_address": string,
"dropoff_lat": number,
"dropoff_lng": number,
"id": string,
"idempotency_key": string,
"last_payment_error": string | null,
"notes": string | null,
"paid_at": string | null,
"payment_status": Database["public"]['Enums']["payment_status"],
"refund_attempt": number,
"refunded_amount_cents": number,
"short_code": string,
"status": Database["public"]['Enums']["order_status"],
"stripe_payment_intent_id": string | null,
"stripe_refund_id": string | null,
"subtotal_cents": number,
"tax_cents": number,
"total_cents": number,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "orders"
        isOneToOne: false
        isSetofReturn: true
      } },
"srv_record_payment_error":
{ Args: { "p_error": string,"p_pi": string }; Returns: undefined
                           },
"srv_request_cancel":
{ Args: { "p_actor": string,"p_order": string,"p_reason"?: string }; Returns: Json
                           },
"srv_reset_test_user_password":
{ Args: { "p_password": string,"p_user": string }; Returns: undefined
                           },
"srv_set_refund_id":
{ Args: { "p_attempt": number,"p_order": string,"p_refund_id": string }; Returns: undefined
                           },
"unregister_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"upsert_driver_location":
{ Args: { "p_accuracy": number,"p_delivery": string,"p_heading": number,"p_lat": number,"p_lng": number,"p_recorded_at": string,"p_speed": number }; Returns: undefined
                           }
          }
          Enums: {
            "delivery_status": "unassigned"|"assigned"|"picked_up"|"delivered"|"cancelled","order_status": "pending_payment"|"confirmed"|"delivered"|"cancelled","payment_status": "unpaid"|"paid"|"void_pending"|"voided"|"refund_pending"|"refunded"|"refund_failed","user_role": "customer"|"driver"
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
            "delivery_status": ["unassigned", "assigned", "picked_up", "delivered", "cancelled"],"order_status": ["pending_payment", "confirmed", "delivered", "cancelled"],"payment_status": ["unpaid", "paid", "void_pending", "voided", "refund_pending", "refunded", "refund_failed"],"user_role": ["customer", "driver"]
          }
        }
} as const
