export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      business_order_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string
          company_id: string
          courier_membership_id: string
          end_reason: string | null
          ended_at: string | null
          ended_by: string | null
          id: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by: string
          company_id: string
          courier_membership_id: string
          end_reason?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          order_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string
          company_id?: string
          courier_membership_id?: string
          end_reason?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_order_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_order_assignments_company_id_courier_membership_i_fkey"
            columns: ["company_id", "courier_membership_id"]
            isOneToOne: false
            referencedRelation: "company_memberships"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "business_order_assignments_company_id_order_id_fkey"
            columns: ["company_id", "order_id"]
            isOneToOne: false
            referencedRelation: "business_orders"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "business_order_assignments_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      business_order_events: {
        Row: {
          actor_user_id: string
          company_id: string
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          new_status: Database["public"]["Enums"]["order_status"] | null
          note: string | null
          old_status: Database["public"]["Enums"]["order_status"] | null
          order_id: string
          reason: Database["public"]["Enums"]["non_delivery_reason"] | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          company_id: string
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          new_status?: Database["public"]["Enums"]["order_status"] | null
          note?: string | null
          old_status?: Database["public"]["Enums"]["order_status"] | null
          order_id: string
          reason?: Database["public"]["Enums"]["non_delivery_reason"] | null
        }
        Update: {
          actor_user_id?: string
          company_id?: string
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          new_status?: Database["public"]["Enums"]["order_status"] | null
          note?: string | null
          old_status?: Database["public"]["Enums"]["order_status"] | null
          order_id?: string
          reason?: Database["public"]["Enums"]["non_delivery_reason"] | null
        }
        Relationships: [
          {
            foreignKeyName: "business_order_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_order_events_company_id_order_id_fkey"
            columns: ["company_id", "order_id"]
            isOneToOne: false
            referencedRelation: "business_orders"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      business_orders: {
        Row: {
          address: string
          amount_to_collect: number
          cancelled_at: string | null
          city: string
          company_id: string
          created_at: string
          created_by: string
          customer_name: string
          customer_phone: string
          delivery_instructions: string | null
          description: string
          id: string
          latitude: number | null
          longitude: number | null
          neighborhood: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          payment_status: Database["public"]["Enums"]["payment_status"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          address: string
          amount_to_collect?: number
          cancelled_at?: string | null
          city: string
          company_id: string
          created_at?: string
          created_by: string
          customer_name: string
          customer_phone: string
          delivery_instructions?: string | null
          description: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
          updated_by: string
        }
        Update: {
          address?: string
          amount_to_collect?: number
          cancelled_at?: string | null
          city?: string
          company_id?: string
          created_at?: string
          created_by?: string
          customer_name?: string
          customer_phone?: string
          delivery_instructions?: string | null
          description?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          neighborhood?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_orders_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          created_by: string
          id: string
          legal_name: string | null
          name: string
          status: Database["public"]["Enums"]["company_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          legal_name?: string | null
          name: string
          status?: Database["public"]["Enums"]["company_status"]
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          legal_name?: string | null
          name?: string
          status?: Database["public"]["Enums"]["company_status"]
        }
        Relationships: [
          {
            foreignKeyName: "companies_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_invitation_events: {
        Row: {
          actor_user_id: string | null
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          invitation_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          invitation_id: string
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          invitation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_invitation_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_invitation_events_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "company_invitations"
            referencedColumns: ["id"]
          },
        ]
      }
      company_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          company_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          role: Database["public"]["Enums"]["company_role"]
          status: Database["public"]["Enums"]["company_invitation_status"]
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          company_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          role: Database["public"]["Enums"]["company_role"]
          status?: Database["public"]["Enums"]["company_invitation_status"]
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          company_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          role?: Database["public"]["Enums"]["company_role"]
          status?: Database["public"]["Enums"]["company_invitation_status"]
        }
        Relationships: [
          {
            foreignKeyName: "company_invitations_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_invitations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      company_membership_events: {
        Row: {
          actor_user_id: string
          company_id: string
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          membership_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          company_id: string
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          membership_id: string
        }
        Update: {
          actor_user_id?: string
          company_id?: string
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          membership_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_membership_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_membership_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_membership_events_company_id_membership_id_fkey"
            columns: ["company_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "company_memberships"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      company_memberships: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          role: Database["public"]["Enums"]["company_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by: string
          id?: string
          is_active?: boolean
          role: Database["public"]["Enums"]["company_role"]
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["company_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_memberships_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_memberships_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_activity: {
        Row: {
          changed_at: string
          changed_by: string
          id: string
          membership_id: string
          note: string | null
          state: Database["public"]["Enums"]["courier_activity_state"]
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by: string
          id?: string
          membership_id: string
          note?: string | null
          state: Database["public"]["Enums"]["courier_activity_state"]
        }
        Update: {
          changed_at?: string
          changed_by?: string
          id?: string
          membership_id?: string
          note?: string | null
          state?: Database["public"]["Enums"]["courier_activity_state"]
        }
        Relationships: [
          {
            foreignKeyName: "courier_activity_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courier_activity_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "company_memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_details: {
        Row: {
          company_id: string
          created_at: string
          employee_code: string | null
          membership_id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          employee_code?: string | null
          membership_id: string
          notes?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          employee_code?: string | null
          membership_id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courier_details_company_id_membership_id_fkey"
            columns: ["company_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "company_memberships"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "courier_details_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: true
            referencedRelation: "company_memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_order_events: {
        Row: {
          actor_user_id: string
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          new_status: Database["public"]["Enums"]["order_status"] | null
          old_status: Database["public"]["Enums"]["order_status"] | null
          order_id: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id: string
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          new_status?: Database["public"]["Enums"]["order_status"] | null
          old_status?: Database["public"]["Enums"]["order_status"] | null
          order_id: string
        }
        Update: {
          actor_user_id?: string
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          new_status?: Database["public"]["Enums"]["order_status"] | null
          old_status?: Database["public"]["Enums"]["order_status"] | null
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_order_events_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "personal_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_orders: {
        Row: {
          address: string
          amount_to_collect: number
          cancelled_at: string | null
          city: string
          created_at: string
          customer_name: string
          customer_phone: string
          customer_user_id: string
          delivery_instructions: string | null
          description: string
          id: string
          neighborhood: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          payment_status: Database["public"]["Enums"]["payment_status"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          amount_to_collect?: number
          cancelled_at?: string | null
          city: string
          created_at?: string
          customer_name: string
          customer_phone: string
          customer_user_id: string
          delivery_instructions?: string | null
          description: string
          id?: string
          neighborhood?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Update: {
          address?: string
          amount_to_collect?: number
          cancelled_at?: string | null
          city?: string
          created_at?: string
          customer_name?: string
          customer_phone?: string
          customer_user_id?: string
          delivery_instructions?: string | null
          description?: string
          id?: string
          neighborhood?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_orders_customer_user_id_fkey"
            columns: ["customer_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_type: Database["public"]["Enums"]["account_type"]
          created_at?: string
          display_name: string
          id: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          expo_push_token: string
          id: string
          platform: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expo_push_token: string
          id?: string
          platform?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expo_push_token?: string
          id?: string
          platform?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_my_company_invitation: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      activate_company_member: {
        Args: { p_membership: string }
        Returns: undefined
      }
      add_company_member: {
        Args: {
          p_company: string
          p_employee_code?: string
          p_role: Database["public"]["Enums"]["company_role"]
          p_user: string
        }
        Returns: string
      }
      assign_courier: {
        Args: { p_courier_membership: string; p_order: string }
        Returns: string
      }
      can_admin_read_company_profile: {
        Args: { p_profile: string }
        Returns: boolean
      }
      can_admin_read_profile: { Args: { p_profile: string }; Returns: boolean }
      cancel_business_order: {
        Args: { p_note?: string; p_order: string }
        Returns: undefined
      }
      cancel_personal_order: { Args: { p_order: string }; Returns: undefined }
      create_business_order: {
        Args: {
          p_address: string
          p_amount: number
          p_city: string
          p_company: string
          p_customer_name: string
          p_customer_phone: string
          p_description: string
          p_instructions: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_neighborhood: string
          p_payment: Database["public"]["Enums"]["payment_status"]
        }
        Returns: string
      }
      create_company_invitation: {
        Args: {
          p_email: string
          p_role: Database["public"]["Enums"]["company_role"]
        }
        Returns: string
      }
      create_company_with_owner: {
        Args: { p_legal_name: string; p_name: string; p_owner: string }
        Returns: string
      }
      create_personal_order: {
        Args: {
          p_address: string
          p_amount: number
          p_city: string
          p_customer_name: string
          p_customer_phone: string
          p_description: string
          p_instructions: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_neighborhood: string
          p_payment: Database["public"]["Enums"]["payment_status"]
        }
        Returns: string
      }
      current_membership_id: { Args: { p_company: string }; Returns: string }
      deactivate_company_admin: {
        Args: { p_membership: string }
        Returns: undefined
      }
      deactivate_courier: { Args: { p_membership: string }; Returns: number }
      edit_business_order: {
        Args: {
          p_address: string
          p_amount: number
          p_city: string
          p_customer_name: string
          p_customer_phone: string
          p_description: string
          p_instructions: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_neighborhood: string
          p_order: string
          p_payment: Database["public"]["Enums"]["payment_status"]
        }
        Returns: undefined
      }
      edit_personal_order: {
        Args: {
          p_address: string
          p_amount: number
          p_city: string
          p_customer_name: string
          p_customer_phone: string
          p_description: string
          p_instructions: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_neighborhood: string
          p_order: string
          p_payment: Database["public"]["Enums"]["payment_status"]
        }
        Returns: undefined
      }
      is_assigned_courier: { Args: { p_order: string }; Returns: boolean }
      is_company_admin: { Args: { p_company: string }; Returns: boolean }
      is_company_member: { Args: { p_company: string }; Returns: boolean }
      is_courier_order_participant: {
        Args: { p_order: string }
        Returns: boolean
      }
      reassign_courier: {
        Args: { p_new_membership: string; p_order: string }
        Returns: string
      }
      record_invitation_delivery: {
        Args: { p_delivered: boolean; p_invitation: string }
        Returns: undefined
      }
      register_push_token: {
        Args: { p_expo_push_token: string; p_platform?: string }
        Returns: undefined
      }
      reject_inactive_auth_user: { Args: { event: Json }; Returns: Json }
      revoke_company_invitation: {
        Args: { p_invitation: string }
        Returns: undefined
      }
      set_business_order_status: {
        Args: {
          p_note?: string
          p_order: string
          p_reason?: Database["public"]["Enums"]["non_delivery_reason"]
          p_status: Database["public"]["Enums"]["order_status"]
        }
        Returns: undefined
      }
      set_courier_activity: {
        Args: {
          p_membership: string
          p_note?: string
          p_state: Database["public"]["Enums"]["courier_activity_state"]
        }
        Returns: undefined
      }
      unregister_push_token: {
        Args: { p_expo_push_token: string }
        Returns: undefined
      }
    }
    Enums: {
      account_type: "business" | "natural_person"
      company_invitation_status:
        | "pending"
        | "accepted"
        | "revoked"
        | "expired"
        | "send_failed"
      company_role: "owner" | "admin" | "courier"
      company_status: "active" | "suspended" | "closed"
      courier_activity_state: "available" | "busy" | "unavailable"
      non_delivery_reason:
        | "customer_unresponsive"
        | "customer_absent"
        | "wrong_address"
        | "customer_rejected"
        | "product_issue"
        | "other"
      order_status:
        | "pending"
        | "picked_up"
        | "in_transit"
        | "delivered"
        | "not_delivered"
        | "cancelled"
      payment_method: "cash" | "transfer" | "card" | "other" | "not_applicable"
      payment_status:
        | "pending"
        | "paid"
        | "not_paid"
        | "partially_paid"
        | "not_applicable"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      account_type: ["business", "natural_person"],
      company_invitation_status: [
        "pending",
        "accepted",
        "revoked",
        "expired",
        "send_failed",
      ],
      company_role: ["owner", "admin", "courier"],
      company_status: ["active", "suspended", "closed"],
      courier_activity_state: ["available", "busy", "unavailable"],
      non_delivery_reason: [
        "customer_unresponsive",
        "customer_absent",
        "wrong_address",
        "customer_rejected",
        "product_issue",
        "other",
      ],
      order_status: [
        "pending",
        "picked_up",
        "in_transit",
        "delivered",
        "not_delivered",
        "cancelled",
      ],
      payment_method: ["cash", "transfer", "card", "other", "not_applicable"],
      payment_status: [
        "pending",
        "paid",
        "not_paid",
        "partially_paid",
        "not_applicable",
      ],
    },
  },
} as const