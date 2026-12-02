// Supabase project for the LTP Factory Superapp.
// Both values are public by design (they sit in every visitor's browser); Row Level Security protects the data.
// Never put the secret / service_role key here.
window.LTP_CONFIG = {
  supabaseUrl: 'https://zwxebxvfhjhydrzywtoq.supabase.co',
  // public half of the phone-alarm (web push) key; the private half is a Supabase secret, never here
  vapidPublicKey: 'BAs6P0i7ErX9CE6GgBBDhGOpsnEI-bQZ5CXmguG7tuiaLYW2X6Ty4dK4M2jiUX49jirhu6DOOJEX6U_z29Bi6Yo',
  supabaseKey: 'sb_publishable_TCfGz79WpvbltNTJbs5xXQ_X2DSfCDU',
};
