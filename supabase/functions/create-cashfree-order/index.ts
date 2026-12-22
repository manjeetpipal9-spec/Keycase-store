import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const API_VERSION = "2026-01-01";
const CASHFREE_BASE = "https://api.cashfree.com/pg";
const ALLOWED_ORIGINS = new Set(["https://keycase.store", "https://www.keycase.store"]);

function cors(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://keycase.store";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}
function reply(req: Request, data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors(req.headers.get("origin")) });
}
async function readJson(res: Response) {
  const raw = await res.text();
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
function digits(value: unknown) { return String(value ?? "").replace(/\D/g, ""); }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req.headers.get("origin")) });
  if (req.method !== "POST") return reply(req, { error: "Only POST requests are allowed." }, 405);
  const origin = req.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return reply(req, { error: "Origin not allowed." }, 403);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const clientId = Deno.env.get("CASHFREE_CLIENT_ID");
    const clientSecret = Deno.env.get("CASHFREE_CLIENT_SECRET");
    if (!supabaseUrl || !serviceRoleKey) return reply(req, { error: "Payment database configuration is incomplete." }, 500);
    const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply(req, { error: "Invalid JSON request." }, 400); }
    const action = String(body.action || (Array.isArray(body.items) ? "checkout" : "")).trim().toLowerCase();

    if (action === "catalog") {
      const { data, error } = await db.from("products")
        .select("id,name,model,price,stock,image_url,active,brand,category,compatible_models,image_urls,track_inventory,section")
        .eq("active", true).or("track_inventory.eq.false,stock.gt.0").order("id");
      if (error) return reply(req, { error: "Product catalog unavailable." }, 500);
      return reply(req, { products: data || [] });
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    let user: { id: string; email?: string } | null = null;
    if (token) {
      const { data: authData } = await db.auth.getUser(token);
      user = authData?.user || null;
    }
    // All customer orders and account actions require a verified Supabase user session.
    // Catalog remains public; checkout identity is always taken from the authenticated Google account.
    if (!user?.id || !user.email) {
      return reply(req, { error: "Please sign in with Google before checkout or accessing your account." }, 401);
    }

    if (action === "my_orders") {
      const { data, error } = await db.from("orders")
        .select("id,created_at,total,status,payment_status,items,cashfree_order_id")
        .eq("customer_email", user.email).order("created_at", { ascending: false }).limit(50);
      if (error) return reply(req, { error: "Your orders could not be loaded." }, 500);
      return reply(req, { orders: data || [] });
    }

    if (!clientId || !clientSecret) return reply(req, { error: "Cashfree server credentials are not configured. Please contact store support." }, 500);

    let orderId = String(body.orderId || "").trim();
    if (action === "checkout") {
      const customer = (body.customer && typeof body.customer === "object" ? body.customer : {}) as Record<string, unknown>;
      const name = String(customer.name || "").trim().slice(0, 100);
      const phone = digits(customer.phone).slice(-10);
      const pincode = digits(customer.pincode);
      const city = String(customer.city || "").trim().slice(0, 100);
      const state = String(customer.state || "").trim().slice(0, 100);
      const address = String(customer.address || "").trim().slice(0, 500);
      // Never trust a customer-supplied checkout email. Bind every order to the
      // email returned by Supabase after validating the bearer access token above.
      const email = String(user.email).trim().slice(0, 254);
      if (!name || phone.length !== 10 || !address ||
          (pincode && !/^\d{6}$/.test(pincode)) ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return reply(req, { error: "Please enter your name, valid 10-digit mobile number and full delivery address. Sign in with a Google account that has an email address." }, 400);
      }
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 36) {
        return reply(req, { error: "Your cart is empty or invalid." }, 400);
      }
      const quantities = new Map<string, { id: string; qty: number; brand: string; model: string; magsafe: string }>();
      for (const item of body.items as Array<Record<string, unknown>>) {
        const id = String(item.product_id || "").trim();
        const qty = Number(item.qty ?? item.quantity);
        if (!/^[0-9]{1,18}$/.test(id) || !Number.isInteger(qty) || qty < 1 || qty > 50) return reply(req, { error: "Invalid product or quantity in cart." }, 400);
        const brand = String(item.selected_brand || "").trim().slice(0, 80);
        const model = String(item.selected_model || "").trim().slice(0, 120);
        const magsafe = String(item.magsafe_option || "").trim();
        if ((brand || model || magsafe) && (!brand || !model || !["With MagSafe", "Without MagSafe"].includes(magsafe))) return reply(req, { error: "Please select your phone brand, exact model, and MagSafe option." }, 400);
        const key = [id, brand, model, magsafe].join("|");
        const previous = quantities.get(key);
        quantities.set(key, { id, qty: (previous?.qty || 0) + qty, brand, model, magsafe });
      }
      const totalQty = [...quantities.values()].reduce((sum, q) => sum + q.qty, 0);
      if (totalQty > 100) return reply(req, { error: "Cart quantity limit exceeded." }, 400);
      const ids = [...new Set([...quantities.values()].map(q => q.id))];
      const productRows = await Promise.all(ids.map(async (id) => {
        const result = await db.from("products")
          .select("id,name,model,price,stock,active,is_active,stock_quantity,variant_color,image_url,track_inventory,section,brand,compatible_models,mobile_models,magsafe_option").eq("id", Number(id)).maybeSingle();
        if (result.error) {
          console.error("Product price lookup failed", { productId: id, code: result.error.code, message: result.error.message, details: result.error.details, hint: result.error.hint });
          return { data: null, error: result.error };
        }
        return { data: result.data, error: null };
      }));
      const productsError = productRows.find((row) => row.error)?.error;
      if (productsError) return reply(req, { error: "Could not verify current product prices. Please retry or contact store support." }, 503);
      const products = productRows.map((row) => row.data).filter(Boolean);
      const productMap = new Map((products || []).map((p: Record<string, unknown>) => [String(p.id), p]));
      const orderItems: Array<Record<string, unknown>> = [];
      const freeTemperedChoice = String(body.free_tempered_choice || "").trim();
      let freeTemperedGift: Record<string, unknown> | null = null;
      if (freeTemperedChoice) {
        if (!["membrane", "clear"].includes(freeTemperedChoice)) return reply(req, { error: "Please choose a valid free tempered glass option." }, 400);
        const { data: giftSettings, error: giftSettingsError } = await db.from("site_settings").select("settings").eq("id", 1).maybeSingle();
        if (giftSettingsError) return reply(req, { error: "Free gift options could not be verified. Please retry." }, 503);
        const giftImages = (giftSettings?.settings as Record<string, unknown> | undefined)?.free_tempered_images as Record<string, unknown> | undefined;
        const giftImage = String(giftImages?.[freeTemperedChoice] || "").trim();
        if (!giftImage || !/^https:\/\//i.test(giftImage)) return reply(req, { error: "That free tempered glass option is not available. Please refresh and choose again." }, 409);
        freeTemperedGift = {
          is_free_gift: true,
          free_gift_type: freeTemperedChoice,
          name: freeTemperedChoice === "membrane" ? "FREE GIFT - Membrane Tempered" : "FREE GIFT - Clear Tempered",
          qty: 1,
          price: 0,
          line_total: 0,
          image_url: giftImage,
        };
      }
      const is399OfferProduct = (p: Record<string, unknown>) => Number(p.price) === 399 && (String(p.section || "").toLowerCase().includes("crystal") || String(p.name || "").toLowerCase().includes("crystal clear"));
      const offerQty = [...quantities.values()].reduce((sum, entry) => { const p = productMap.get(entry.id); return sum + (p && is399OfferProduct(p) ? entry.qty : 0); }, 0);
      const offerTotal = (qty: number) => qty <= 0 ? 0 : qty === 1 ? 399 : qty === 2 ? 699 : qty === 3 ? 899 : 999 + (qty - 4) * 249.75;
      let offerRemainingCents = Math.round(offerTotal(offerQty) * 100);
      let offerRemainingQty = offerQty;
      let total = 0;
      for (const entry of quantities.values()) {
        const { id, qty, brand: selectedBrand, model: selectedModel, magsafe: selectedMag } = entry;
        const p = productMap.get(id);
        if (!p || p.active !== true) return reply(req, { error: "A product in your cart is no longer available." }, 409);
        const isCrystal = String(p.section || "").toLowerCase().includes("crystal") || String(p.name || "").toLowerCase().includes("crystal clear");
        if (isCrystal && (!selectedBrand || !selectedModel || !["With MagSafe", "Without MagSafe"].includes(selectedMag))) return reply(req, { error: "Please choose your phone brand, model, and MagSafe option for Crystal Clear Covers." }, 400);
        if (!isCrystal && (selectedBrand || selectedModel || selectedMag)) return reply(req, { error: "Invalid product options." }, 400);
        const price = Number(p.price);
        const stock = Number(p.stock);
        if (!Number.isFinite(price) || price < 1 || (p.track_inventory !== false && (!Number.isInteger(stock) || stock < qty))) {
          return reply(req, { error: "Insufficient stock or invalid price for " + String(p.name || "product") + "." }, 409);
        }
        let lineTotal: number;
        const uses399Offer = is399OfferProduct(p);
        if (uses399Offer) {
          const allocatedCents = qty === offerRemainingQty ? offerRemainingCents : Math.round(offerRemainingCents * qty / offerRemainingQty);
          lineTotal = allocatedCents / 100;
          offerRemainingCents -= allocatedCents;
          offerRemainingQty -= qty;
        } else {
          lineTotal = Math.round(price * qty * 100) / 100;
        }
        total = Math.round((total + lineTotal) * 100) / 100;
        orderItems.push({ product_id: Number(p.id), name: String(p.name || "Phone cover"), model: selectedModel || String(p.model || ""), brand: selectedBrand || String(p.brand || ""), selected_brand: selectedBrand, selected_model: selectedModel, compatible_models: Array.isArray(p.compatible_models) ? p.compatible_models : [], magsafe_option: selectedMag || String(p.magsafe_option || ""), section: String(p.section || ""), variant_color: String(p.variant_color || ""), image_url: String(p.image_url || ""), qty, price: uses399Offer ? Math.round((lineTotal / qty) * 100) / 100 : price, line_total: lineTotal });
      }
      if (freeTemperedGift) orderItems.push(freeTemperedGift);
      if (!Number.isFinite(total) || total < 1) return reply(req, { error: "Invalid order total." }, 400);
      const { data: inserted, error: insertError } = await db.from("orders").insert({
        customer_name: name, customer_email: email || null, phone, pincode: pincode || null, city: city || null, state: state || null, address, shipping_address: address,
        items: orderItems, total, status: "New", payment_status: "UNPAID"
      }).select("id").single();
      if (insertError || !inserted) {
        console.error("Order insert failed", insertError?.message);
        return reply(req, { error: "Could not save your order. Please retry." }, 500);
      }
      orderId = String(inserted.id);
    } else if (action !== "create" && action !== "verify") {
      return reply(req, { error: "Unknown action." }, 400);
    }

    if (!/^\d{1,18}$/.test(orderId)) return reply(req, { error: "Invalid store order number." }, 400);
    const { data: order, error: orderError } = await db.from("orders")
      .select("id,total,customer_name,phone,customer_email,payment_status,cashfree_order_id,items")
      .eq("id", orderId).maybeSingle();
    if (orderError || !order) return reply(req, { error: "Order not found." }, 404);
    if (action !== "checkout" && String(order.customer_email || "").toLowerCase() !== String(user?.email || "").toLowerCase()) return reply(req, { error: "This order does not belong to your account." }, 403);
    const amount = Number(order.total);
    if (!Number.isFinite(amount) || amount < 1) return reply(req, { error: "Invalid order amount." }, 400);

    if (action === "create" || action === "checkout") {
      if (String(order.payment_status).toUpperCase() === "PAID") return reply(req, { error: "This order is already paid." }, 409);
      let cashfreeOrderId = String(order.cashfree_order_id || "").trim();
      let paymentSessionId = "";
      if (cashfreeOrderId) {
        const check = await fetch(CASHFREE_BASE + "/orders/" + encodeURIComponent(cashfreeOrderId), {
          headers: { "Accept": "application/json", "x-api-version": API_VERSION, "x-client-id": clientId, "x-client-secret": clientSecret }
        });
        const checkData = await readJson(check);
        if (check.ok && checkData.payment_session_id && String(checkData.order_status).toUpperCase() === "ACTIVE") paymentSessionId = String(checkData.payment_session_id);
        else if (check.status === 404 || (check.ok && String(checkData.order_status).toUpperCase() !== "ACTIVE")) cashfreeOrderId = "";
        else if (!check.ok) return reply(req, { error: "Could not check your previous Cashfree payment attempt. Retry shortly." }, 502);
      }
      if (!cashfreeOrderId || !paymentSessionId) {
        cashfreeOrderId = "kc_" + order.id + "_" + Date.now();
        const returnUrl = new URL("https://keycase.store/");
        returnUrl.searchParams.set("cashfree_order_id", cashfreeOrderId);
        // Legacy storefront reads order_id from Cashfree return URL.
        returnUrl.searchParams.set("order_id", cashfreeOrderId);
        returnUrl.searchParams.set("store_order_id", String(order.id));
        const cashfree = await fetch(CASHFREE_BASE + "/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json", "x-api-version": API_VERSION, "x-client-id": clientId, "x-client-secret": clientSecret },
          body: JSON.stringify({
            order_id: cashfreeOrderId, order_amount: Math.round(amount * 100) / 100, order_currency: "INR",
            customer_details: { customer_id: "keycase_" + order.id, customer_name: String(order.customer_name || "KEYCASE Customer").slice(0, 100), customer_phone: digits(order.phone).slice(-10) },
            order_meta: { return_url: returnUrl.toString(), payment_methods: "cc,dc,nb,upi", upi_app_priority: ["gpay", "phonepe", "paytm"] }, order_note: "KEYCASE.STORE order " + order.id
          })
        });
        const cashfreeData = await readJson(cashfree);
        if (!cashfree.ok || !cashfreeData.payment_session_id) {
          console.error("Cashfree create failed", cashfree.status, cashfreeData);
          return reply(req, { error: cashfreeData.message || "Cashfree could not start payment.", order_id: String(order.id) }, 502);
        }
        paymentSessionId = String(cashfreeData.payment_session_id);
        const { error: saveError } = await db.from("orders").update({ cashfree_order_id: cashfreeOrderId, payment_status: "UNPAID" }).eq("id", order.id);
        if (saveError) return reply(req, { error: "Payment session was created but could not be saved. Contact support with order #" + order.id }, 500);
      }
      return reply(req, { payment_session_id: paymentSessionId, cashfree_order_id: cashfreeOrderId, order_id: String(order.id), mode: "production" });
    }

    if (action === "verify") {
      const requestedId = String(body.cashfreeOrderId || "").trim();
      const savedId = String(order.cashfree_order_id || "").trim();
      if (!requestedId || requestedId !== savedId) return reply(req, { error: "Cashfree order reference mismatch." }, 400);
      if (String(order.payment_status).toUpperCase() === "PAID") return reply(req, { verified: true, payment_status: "PAID" });
      const response = await fetch(CASHFREE_BASE + "/orders/" + encodeURIComponent(savedId) + "/payments", {
        headers: { "Accept": "application/json", "x-api-version": API_VERSION, "x-client-id": clientId, "x-client-secret": clientSecret }
      });
      const paymentData = await readJson(response);
      if (!response.ok || !Array.isArray(paymentData)) return reply(req, { error: "Cashfree payment verification is temporarily unavailable." }, 502);
      const success = paymentData.find((p: Record<string, unknown>) =>
        String(p.payment_status || "").toUpperCase() === "SUCCESS" &&
        Math.round(Number(p.payment_amount) * 100) === Math.round(amount * 100)
      );
      if (!success) return reply(req, { verified: false, payment_status: "UNPAID" });
      const paymentId = success.cf_payment_id == null ? null : String(success.cf_payment_id);
      const paidAt = success.payment_completion_time || success.payment_time || new Date().toISOString();
      const { data: confirmData, error: confirmError } = await db.rpc("confirm_keycase_paid_order", {
        p_order_id: Number(order.id), p_payment_id: paymentId, p_paid_at: paidAt
      });
      if (confirmError || !confirmData?.paid) {
        console.error("Paid order confirmation failed", confirmError?.message);
        return reply(req, { error: "Cashfree payment was successful, but stock/order confirmation needs store support. Keep your order number #" + order.id }, 500);
      }
      return reply(req, { verified: true, payment_status: "PAID", order_id: String(order.id) });
    }
    return reply(req, { error: "Unknown action." }, 400);
  } catch (err) {
    console.error("Payment function error", err);
    return reply(req, { error: "Unexpected payment service error. Please retry." }, 500);
  }
});
