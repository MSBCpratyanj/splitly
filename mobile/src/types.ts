export interface Me {
  id: number;
  name: string;
  email: string;
  registered: boolean;
  avatar_url: string | null;
  upi_id: string | null;
  default_currency: string;
  email_notifications: boolean;
  has_password: boolean;
  google_linked: boolean;
}
export interface AuthResult {
  token: string;
  user: Me;
}
