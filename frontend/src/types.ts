export interface Profile {
  id: string; email: string; name: string; diet: string; allergens: string[]; default_budget: number;
  address: { line: string; city: string; lat: number; lng: number };
}
export interface CartLine { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; }
export interface Cart {
  restaurant: { id: string; name: string; is_open: boolean } | null; items: CartLine[]; total: number; subtotal?: number;
  eta_minutes?: number | null; budget?: number; warnings: { code: string; message: string }[]; requires_high_value_ack?: boolean;
}
export interface Preview extends Cart { confirmation_id: string; expires_at: string; delivery_address?: string }
export interface Order {
  id: string; status: string; total: number; eta_minutes: number; eta_remaining_minutes: number;
  restaurant: { id: string; name: string }; status_history: { status: string; at: string }[];
}
export interface ToolStep { id: string; name: string; args: unknown; ok?: boolean; error_code?: string | null; summary?: string }
export interface ChatMsg {
  role: "user" | "assistant"; text: string; tools: ToolStep[]; preview?: Preview; order?: Order; error?: string; streaming?: boolean;
}
