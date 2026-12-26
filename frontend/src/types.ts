export interface Profile {
  id: string; email: string; name: string; diet: string; allergens: string[]; custom_allergens?: string[]; default_budget: number; phone?: string | null; onboarded: boolean; gender?: "male" | "female" | null; home_address?: Profile["address"]; recipient?: { name: string; phone: string } | null; exploring?: boolean;
  address: { line: string; city: string; lat: number; lng: number };
}
export interface CartLine { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; }
export interface Cart {
  restaurant: { id: string; name: string; is_open: boolean } | null; items: CartLine[]; total: number; subtotal?: number;
  eta_minutes?: number | null; budget?: number; warnings: { code: string; message: string }[]; requires_high_value_ack?: boolean;
}
export interface Preview extends Cart { confirmation_id: string; expires_at: string; delivery_address?: string; recipient?: { name: string; phone: string } | null }
export interface Order {
  id: string; status: string; total: number; eta_minutes: number; eta_remaining_minutes: number;
  restaurant: { id: string; name: string }; status_history: { status: string; at: string }[];
  items?: { name: string; quantity: number; unit_price: number; line_total: number }[]; placed_at?: string;
  delivery_address?: { line: string; city: string } | null; seconds_to_delivery?: number; stage_seconds_left?: number;
}
export interface ToolStep { id: string; name: string; args: unknown; ok?: boolean; error_code?: string | null; summary?: string }
export interface ChatMsg {
  role: "user" | "assistant"; text: string; tools: ToolStep[]; preview?: Preview; order?: Order; error?: string; streaming?: boolean;
}
