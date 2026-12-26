import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import MapPicker from '../components/MapPicker';
import { Search, ShoppingBag, Store, Image as ImageIcon, Plus, Minus, ArrowRight, MapPin, Sparkles, TrendingDown, ShoppingCart } from 'lucide-react';

const CATEGORIES = [
  { id: 'all', label: 'الكل' },
  { id: 'restaurants', label: 'مطاعم' },
  { id: 'grocery', label: 'بقالة' },
  { id: 'pharmacy', label: 'صيدلية' },
  { id: 'electronics', label: 'إلكترونيات' },
  { id: 'gifts', label: 'هدايا' },
];

function normalizeArabic(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
}

export default function CustomerApp({ profile }) {
  const [cities, setCities] = useState([]);
  const [selectedCityId, setSelectedCityId] = useState('');
  const [zones, setZones] = useState([]);
  const [stores, setStores] = useState([]);
  const [allCityProducts, setAllCityProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeStore, setActiveStore] = useState(null);
  const [storeTab, setStoreTab] = useState('menu');
  const [products, setProducts] = useState([]);
  const [gallery, setGallery] = useState([]);

  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem("talabatak_cart");
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("talabatak_cart", JSON.stringify(cart));
    } catch (e) {}
  }, [cart]);
  const [showCart, setShowCart] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showCustomDelivery, setShowCustomDelivery] = useState(false);
  const [pickupAddress, setPickupAddress] = useState("");
  const [customDetails, setCustomDetails] = useState("");

  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [customerName, setCustomerName] = useState(profile?.full_name || localStorage.getItem('talabatak_name') || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || localStorage.getItem('talabatak_phone') || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [mapPos, setMapPos] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [viewMode, setViewMode] = useState('browse');
  const [myOrders, setMyOrders] = useState([]);

  useEffect(() => {
    if (profile?.phone) setCustomerPhone(profile.phone);
    if (profile?.full_name) setCustomerName(profile.full_name);
  }, [profile]);

  useEffect(() => {
    const init = async () => {
      await supabase.rpc("auto_suspend_expired_stores");
      const { data: cData } = await supabase.from('cities').select('*').eq('is_active', true);
      if (cData && cData.length > 0) {
        setCities(cData);
        const initialCity = profile?.city_id && cData.some((c) => c.id === profile.city_id) ? profile.city_id : cData[0].id;
        setSelectedCityId(initialCity);
      }
      const { data: sData } = await supabase
        .from('stores')
        .select('*, cities(name, currency)')
        .eq('is_approved', true)
        .order('is_open', { ascending: false });
      if (sData) setStores(sData);
    };
    init();
  }, [profile]);

  useEffect(() => {
    if (!selectedCityId) return;
    supabase.from('zones').select('*').eq('city_id', selectedCityId).eq('is_active', true).then(({ data }) => {
      if (data) {
        setZones(data);
        setSelectedZoneId(data[0]?.id || '');
      }
    });
  }, [selectedCityId]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setAllCityProducts([]);
      return;
    }
    const timer = setTimeout(async () => {
      let query = supabase
        .from('products')
        .select('*, stores!inner(id, name, city_id, is_open, is_approved, commission_rate, owner_id, cities(currency))')
        .eq('is_available', true)
        .eq('stores.is_approved', true)
        .ilike('name', `%${q}%`)
        .order('price', { ascending: true })
        .limit(20);
      if (selectedCityId) {
        query = query.eq('stores.city_id', selectedCityId);
      }
      const { data } = await query;
      if (data) setAllCityProducts(data);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCityId]);

  const smartPriceComparison = useMemo(() => {
    if (searchQuery.trim().length < 2 || allCityProducts.length === 0) return null;
    const matching = [...allCityProducts].sort((a, b) => Number(a.price) - Number(b.price));

    if (matching.length === 0) return null;

    const lowestPrice = Number(matching[0].price);
    const highestPrice = Number(matching[matching.length - 1].price);

    return {
      items: matching.map((item) => ({
        ...item,
        priceDiff: Number(item.price) - lowestPrice,
        isCheapest: Number(item.price) === lowestPrice,
      })),
      maxSavings: highestPrice - lowestPrice,
      currency: matching[0].stores?.cities?.currency || '',
    };
  }, [searchQuery, allCityProducts, selectedCityId]);

  const loadMyOrders = async () => {
    const savedPhone = customerPhone || localStorage.getItem('talabatak_phone');
    if (!profile && !savedPhone) {
      setMyOrders([]);
      return;
    }

    let query = supabase
      .from('orders')
      .select('*, stores(name), cities(currency), order_items(*)')
      .not('status', 'in', '(completed,cancelled)')
      .order('created_at', { ascending: false });

    if (profile?.id) {
      query = query.eq('customer_id', profile.id);
    } else {
      query = query.eq('customer_phone', savedPhone);
    }

    const { data } = await query;
    if (data) setMyOrders(data);
  };

  useEffect(() => {
    if (viewMode === 'orders') loadMyOrders();
  }, [viewMode, profile]);

  const openStore = async (store) => {
    if (!store) return;
    setActiveStore(store);
    setStoreTab('menu');
    if (store.city_id) setSelectedCityId(store.city_id);

    const [pRes, gRes] = await Promise.all([
      supabase.from('products').select('*').eq('store_id', store.id).eq('is_available', true),
      supabase.from('store_gallery').select('*').eq('store_id', store.id),
    ]);
    if (pRes.data) setProducts(pRes.data);
    if (gRes.data) setGallery(gRes.data);
  };

  const addToCart = (product, storeOverride = null) => {
    const targetStore = storeOverride || activeStore || stores.find((s) => s.id === product.store_id);
    if (targetStore && targetStore.is_open === false) {
      alert('عذراً، هذا المتجر مغلق حالياً.');
      return;
    }
    setCart((prev) => {
      const exists = prev.find((i) => i.id === product.id);
      if (exists) {
        return prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: Number(product.price) || 0,
          store_id: product.store_id,
          store_name: targetStore?.name || 'متجر',
          quantity: 1,
        },
      ];
    });
  };

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((i) => (i.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const cartGroupedByStore = useMemo(() => {
    const groups = {};
    cart.forEach((item) => {
      const sId = item.store_id || 'unknown';
      if (!groups[sId]) {
        const stObj = stores.find((s) => s.id === sId);
        groups[sId] = {
          storeId: sId,
          storeName: item.store_name || stObj?.name || 'متجر',
          storeObj: stObj,
          items: [],
          storeSubtotal: 0,
        };
      }
      groups[sId].items.push(item);
      groups[sId].storeSubtotal += Number(item.price || 0) * Number(item.quantity || 1);
    });
    return Object.values(groups);
  }, [cart, stores]);

  const totalItemsCount = cart.reduce((a, b) => a + b.quantity, 0);
  const subtotal = cart.reduce((acc, i) => acc + Number(i.price || 0) * Number(i.quantity || 1), 0);
  const selectedZone = zones.find((z) => z.id === selectedZoneId);
  const baseDeliveryFee = Number(selectedZone?.delivery_fee || 0);
  const extraStoresCount = Math.max(0, cartGroupedByStore.length - 1);
  const deliveryFee = baseDeliveryFee + extraStoresCount * (baseDeliveryFee * 0.5);
  const totalAmount = subtotal + deliveryFee;
  const currentCurrency = cities.find((c) => c.id === selectedCityId)?.currency || 'ل.س';

  const handlePlaceCustomDelivery = async (e) => {
    e.preventDefault();
    if (!customerPhone.trim() || !pickupAddress.trim() || !deliveryAddress.trim() || !customDetails.trim()) {
      return alert("يرجى تعبئة جميع الحقول المطلوبة للتوصيل الخاص.");
    }
    const finalName = customerName.trim() || "زبون طلباتك";
    const finalPhone = customerPhone.trim();
    localStorage.setItem("talabatak_name", finalName);
    localStorage.setItem("talabatak_phone", finalPhone);

    setSubmitting(true);
    try {
      const { data: order, error } = await supabase
        .from("orders")
        .insert({
          order_type: "custom",
          status: "ready",
          customer_id: profile?.id || null,
          customer_name: finalName,
          store_id: null,
          city_id: selectedCityId || null,
          zone_id: selectedZoneId || null,
          pickup_address: pickupAddress.trim(),
          delivery_address: deliveryAddress.trim(),
          customer_phone: finalPhone,
          lat: mapPos?.lat || null,
          lng: mapPos?.lng || null,
          subtotal: 0,
          delivery_fee: baseDeliveryFee,
          total_amount: baseDeliveryFee,
          commission_amount: 0,
          notes: customDetails.trim(),
        })
        .select()
        .single();

      if (error) throw error;

      // إشعار فوري للمناديب المعتمدين في نفس المدينة
      let drvQuery = supabase.from("profiles").select("id").eq("role", "driver").eq("is_approved", true);
      if (selectedCityId) drvQuery = drvQuery.eq("city_id", selectedCityId);
      const { data: drivers } = await drvQuery;

      if (drivers?.length) {
        await supabase.from("notifications").insert(
          drivers.map((d) => ({
            user_id: d.id,
            title: `طلب توصيل خاص جديد #${order.order_number}!`,
            message: `من: ${pickupAddress} إلى: ${deliveryAddress}`,
            type: "order",
            related_id: order.id,
          }))
        );
      }

      setPickupAddress("");
      setCustomDetails("");
      setShowCustomDelivery(false);
      setViewMode("orders");
      alert("تم إرسال طلب التوصيل الخاص بنجاح! سيتواصل معك المندوب قريباً.");
    } catch (err) {
      alert("حدث خطأ: " + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (order) => {
    if (order.driver_id || !["pending", "ready"].includes(order.status)) {
      return alert("عذراً، لا يمكن إلغاء الطلب بعد استلامه من قِبل مندوب التوصيل.");
    }
    if (!confirm(`هل أنت متأكد من إلغاء الطلب #${order.order_number}؟`)) return;

    const { error } = await supabase
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .is("driver_id", null);

    if (error) {
      return alert("تعذر إلغاء الطلب: " + error.message);
    }

    if (order.stores?.owner_id) {
      await supabase.from("notifications").insert({
        user_id: order.stores.owner_id,
        title: `تم إلغاء الطلب #${order.order_number} من الزبون`,
        message: `قام الزبون (${order.customer_name}) بإلغاء الطلب قبل التوصيل.`,
        type: "order",
        related_id: order.id,
      });
    }

    setMyOrders((prev) => prev.filter((item) => item.id !== order.id));
    alert("تم إلغاء الطلب بنجاح.");
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!customerPhone.trim() || !deliveryAddress.trim()) {
      return alert('يرجى إدخال رقم الهاتف والعنوان لإتمام الطلب.');
    }

    const finalName = customerName.trim() || 'زبون طلباتك';
    const finalPhone = customerPhone.trim();
    localStorage.setItem('talabatak_name', finalName);
    localStorage.setItem('talabatak_phone', finalPhone);

    setSubmitting(true);
    try {
      const batchId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

      const storeGroups = cartGroupedByStore;

      for (let idx = 0; idx < storeGroups.length; idx++) {
        const grp = storeGroups[idx];
        const st = grp.storeObj;
        const groupDeliveryFee = idx === 0 ? baseDeliveryFee : baseDeliveryFee * 0.5;
        const commissionAmount = (grp.storeSubtotal * Number(st?.commission_rate || 10)) / 100;

        const { data: order, error } = await supabase
          .from('orders')
          .insert({
            batch_id: batchId,
            customer_id: profile?.id || null,
            customer_name: finalName,
            store_id: grp.storeId,
            city_id: st?.city_id || selectedCityId || null,
            zone_id: selectedZoneId || null,
            delivery_address: deliveryAddress,
            customer_phone: finalPhone,
            lat: mapPos?.lat || null,
            lng: mapPos?.lng || null,
            subtotal: grp.storeSubtotal,
            delivery_fee: groupDeliveryFee,
            total_amount: grp.storeSubtotal + groupDeliveryFee,
            commission_amount: commissionAmount,
            notes: storeGroups.length > 1 ? `[طلب مجمّع من ${storeGroups.length} متاجر] ${notes}` : notes,
          })
          .select()
          .single();

        if (error) throw error;

        const itemsToInsert = grp.items.map((item) => ({
          order_id: order.id,
          product_id: item.id,
          product_name: item.name,
          quantity: item.quantity,
          unit_price: item.price,
        }));
        await supabase.from('order_items').insert(itemsToInsert);

        if (st?.owner_id) {
          await supabase.from('notifications').insert({
            user_id: st.owner_id,
            title: `طلب جديد #${order.order_number}!`,
            message: `لديك طلب جديد بقيمة ${grp.storeSubtotal} ${currentCurrency} من ${finalName} (${finalPhone})`,
            type: 'order',
            related_id: order.id,
          });
        }
      }

      setCart([]);
      setShowCheckout(false);
      setActiveStore(null);
      setViewMode('orders');
      alert('تم إرسال طلبك بنجاح! سيتواصل معك المندوب فور تجهيز الطلب.');
    } catch (err) {
      alert('حدث خطأ أثناء إرسال الطلب: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredStores = stores.filter((s) => {
    const matchCity = !selectedCityId || s.city_id === selectedCityId;
    const matchCat = selectedCategory === 'all' || s.category === selectedCategory;
    const matchSearch = normalizeArabic(s.name).includes(normalizeArabic(searchQuery));
    return matchCity && matchCat && matchSearch;
  });

  const translateStatus = (st) => {
    const map = {
      pending: 'بانتظار موافقة المتجر',
      preparing: 'جاري تجهيز طلبك',
      ready: 'جاهز بانتظار المندوب',
      picked_up: 'المندوب في الطريق إليك',
      delivered: 'تم التوصيل بنجاح',
      cancelled: 'ملغى',
    };
    return map[st] || st;
  };

  return (
    <div className="max-w-5xl mx-auto px-3 py-3 pb-24 space-y-3">
      {/* شريط المدينة وسلة المشتريات وطلباتي */}
      <div className="bg-white px-3 py-2 rounded-2xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <select
            value={selectedCityId}
            onChange={(e) => { setSelectedCityId(e.target.value); setActiveStore(null); }}
            className="text-xs font-extrabold text-gray-800 bg-gray-50 px-2.5 py-1.5 rounded-xl border border-gray-200 focus:outline-none"
          >
            {cities.length === 0 && <option value="">اختر المدينة</option>}
            {cities.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => { setViewMode('browse'); setActiveStore(null); }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${viewMode === 'browse' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            المتاجر
          </button>
          <button
            type="button"
            onClick={() => setViewMode('orders')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${viewMode === 'orders' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            طلباتي
          </button>
          <button
            type="button"
            onClick={() => setShowCart(true)}
            className="relative px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 hover:bg-amber-100 transition"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>السلة</span>
            {totalItemsCount > 0 && (
              <span className="bg-emerald-600 text-white text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
                {totalItemsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewMode === 'orders' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-sm text-gray-900">تتبع طلباتي</h2>
            {!profile && (
              <div className="flex items-center gap-1.5">
                <input
                  type="tel"
                  placeholder="أدخل رقم هاتفك لعرض طلباتك"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="px-2.5 py-1 border rounded-lg text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={loadMyOrders}
                  className="bg-emerald-600 text-white px-2.5 py-1 rounded-lg text-xs font-bold"
                >
                  بحث
                </button>
              </div>
            )}
          </div>
          {myOrders.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لا توجد طلبات مسجلة لهذا الرقم حالياً</div>
          ) : (
            myOrders.map((o) => (
              <div key={o.id} className="bg-white p-4 rounded-2xl border shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm">طلب #{o.order_number} • {o.order_type === "custom" ? "توصيل خاص (من مكان لآخر)" : o.stores?.name}</span>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700">
                    {translateStatus(o.status)}
                  </span>
                </div>
                <div className="text-xs text-gray-500 space-y-1">
                  {o.order_items?.map((i) => (
                    <div key={i.id}>{i.quantity}x {i.product_name}</div>
                  ))}
                </div>
                <div className="pt-2 border-t flex justify-between text-xs font-extrabold">
                  <span>الدفع نقداً عند الاستلام</span>
                  <span className="text-emerald-700">الإجمالي: {o.total_amount} {o.cities?.currency}</span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeStore ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setActiveStore(null)}
            className="text-xs font-bold text-gray-600 flex items-center gap-1 hover:text-emerald-600"
          >
            <ArrowRight className="w-4 h-4" /> العودة للمتاجر (يمكنك إضافة أصناف من متاجر أخرى لنفس السلة)
          </button>

          <div className="bg-white rounded-2xl border overflow-hidden shadow-sm">
            <div className="h-40 bg-gray-100 relative">
              {activeStore.banner_url ? (
                <img src={activeStore.banner_url} alt={activeStore.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gradient-to-r from-emerald-600 to-teal-700 flex items-center justify-center text-white font-bold">
                  {activeStore.name}
                </div>
              )}
            </div>
            <div className="p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {activeStore.logo_url && <img src={activeStore.logo_url} alt="logo" className="w-12 h-12 rounded-xl object-cover border" />}
                <div>
                  <h2 className="text-base font-extrabold text-gray-900">{activeStore.name}</h2>
                  <p className="text-xs text-gray-500">{activeStore.description}</p>
                </div>
              </div>
              <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${activeStore.is_open ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {activeStore.is_open ? 'مفتوح' : 'مغلق'}
              </span>
            </div>

            <div className="flex border-t">
              <button
                type="button"
                onClick={() => setStoreTab('menu')}
                className={`flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 ${storeTab === 'menu' ? 'border-b-2 border-emerald-600 text-emerald-600' : 'text-gray-500'}`}
              >
                <Store className="w-3.5 h-3.5" /> الأصناف ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setStoreTab('gallery')}
                className={`flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 ${storeTab === 'gallery' ? 'border-b-2 border-emerald-600 text-emerald-600' : 'text-gray-500'}`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> صور المتجر ({gallery.length})
              </button>
            </div>
          </div>

          {storeTab === 'menu' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {products.map((p) => {
                const inCart = cart.find((i) => i.id === p.id);
                return (
                  <div key={p.id} className="bg-white p-3 rounded-2xl border border-gray-100 flex items-center justify-between gap-2.5 shadow-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="w-14 h-14 rounded-xl object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-14 h-14 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-extrabold text-xs flex-shrink-0">
                          {String(p.name || '').slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-gray-900 truncate">{p.name}</h4>
                        {p.description && <p className="text-[11px] text-gray-400 line-clamp-1">{p.description}</p>}
                        <div className="text-xs font-extrabold text-emerald-600 mt-0.5">
                          {p.price} {activeStore.cities?.currency}
                        </div>
                      </div>
                    </div>

                    {inCart ? (
                      <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl flex-shrink-0">
                        <button type="button" onClick={() => updateQty(p.id, 1)} className="p-0.5 text-emerald-700"><Plus className="w-3.5 h-3.5" /></button>
                        <span className="text-xs font-extrabold text-emerald-900">{inCart.quantity}</span>
                        <button type="button" onClick={() => updateQty(p.id, -1)} className="p-0.5 text-red-600"><Minus className="w-3.5 h-3.5" /></button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(p, activeStore)}
                        className="bg-emerald-600 text-white px-3 py-2 rounded-xl text-[11px] font-bold hover:bg-emerald-700 transition flex items-center gap-1 flex-shrink-0"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" /> إضافة إلى السلة
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
              {gallery.length === 0 ? (
                <div className="col-span-full bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لم يضف المتجر صوراً إضافية بعد</div>
              ) : (
                gallery.map((g) => (
                  <img key={g.id} src={g.image_url} alt="store" className="w-full h-36 object-cover rounded-2xl border" />
                ))
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-emerald-600 absolute right-3 top-2.5" />
            <input
              type="text"
              placeholder="ابحث عن منتج لمقارنة الأسعار أو ابحث عن متجر..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pr-9 pl-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs shadow-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCustomDelivery(true)}
            className="w-full bg-gradient-to-l from-amber-500 to-orange-500 text-white p-3 rounded-2xl shadow-sm flex items-center justify-between px-4 hover:opacity-95 transition"
          >
            <div className="text-right">
              <div className="font-extrabold text-xs sm:text-sm">اطلب مندوب توصيل خاص (من مكان لآخر)</div>
              <div className="text-[10px] text-amber-50">توصيل أغراض، أوراق، أو شراء حاجة من خارج المتاجر</div>
            </div>
            <span className="bg-white/20 px-3 py-1 rounded-xl text-xs font-extrabold">اطلب الآن</span>
          </button>

          {smartPriceComparison && (
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-3.5 shadow-sm space-y-2.5">
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-xs text-emerald-950">المساعد الذكي لمقارنة الأسعار</h3>
                  <p className="text-[10px] text-emerald-700">
                    {smartPriceComparison.maxSavings > 0
                      ? `يمكنك توفير حتى ${smartPriceComparison.maxSavings.toLocaleString()} ${smartPriceComparison.currency} باختيار المتجر الأوفر`
                      : `تم العثور على ${smartPriceComparison.items.length} خيارات متطابقة في السعر`}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-emerald-100 bg-white rounded-xl border border-emerald-100 overflow-hidden">
                {smartPriceComparison.items.map((item) => (
                  <div key={item.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-xs text-gray-900">{item.name}</span>
                        {item.isCheapest ? (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-0.5">
                            <TrendingDown className="w-3 h-3" /> الأوفر سعراً
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
                            +{item.priceDiff.toLocaleString()} {smartPriceComparison.currency} فرق
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openStore(item.stores)}
                        className="text-[11px] text-emerald-700 font-bold hover:underline mt-0.5 block"
                      >
                        متجر: {item.stores?.name}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-extrabold text-xs text-gray-900">
                        {Number(item.price).toLocaleString()} {smartPriceComparison.currency}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart(item, item.stores)}
                        className="bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg text-[10px] font-bold hover:bg-emerald-700 transition"
                      >
                        + للسلة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {CATEGORIES.map((cat) => (
              <button
                type="button"
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition ${selectedCategory === cat.id ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-gray-600 border border-gray-100'}`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {filteredStores.length === 0 ? (
              <div className="col-span-full bg-white p-10 rounded-2xl text-center text-xs text-gray-400 border">
                لا توجد متاجر متاحة في هذه المدينة أو القسم حالياً
              </div>
            ) : (
              filteredStores.map((store) => (
                <div
                  key={store.id}
                  onClick={() => openStore(store)}
                  className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-md transition cursor-pointer flex flex-col group"
                >
                  <div className="h-28 sm:h-32 bg-gray-100 relative overflow-hidden">
                    {store.banner_url ? (
                      <img
                        src={store.banner_url}
                        alt={store.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white font-extrabold text-xs px-2 text-center">
                        {store.name}
                      </div>
                    )}
                    <span className={`absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm ${store.is_open ? 'bg-white/95 text-emerald-700' : 'bg-red-600 text-white'}`}>
                      {store.is_open ? 'مفتوح' : 'مغلق'}
                    </span>
                  </div>

                  <div className="p-2.5 flex items-center gap-2">
                    {store.logo_url ? (
                      <img src={store.logo_url} alt="logo" className="w-9 h-9 rounded-xl object-cover border border-gray-100 flex-shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-extrabold text-xs flex-shrink-0">
                        {String(store.name || '').slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-xs text-gray-900 truncate">{store.name}</h3>
                      <p className="text-[10px] text-gray-400 truncate mt-0.5">{store.description || store.cities?.name}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* الشريط السفلي لفتح سلة المشتريات */}
      {cart.length > 0 && !showCart && !showCheckout && (
        <div className="fixed bottom-4 left-3 right-3 max-w-4xl mx-auto z-30">
          <button
            type="button"
            onClick={() => setShowCart(true)}
            className="w-full bg-emerald-600 text-white p-3.5 rounded-2xl shadow-xl flex items-center justify-between font-extrabold text-xs sm:text-sm hover:bg-emerald-700 transition"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" />
              عرض سلة المشتريات ({totalItemsCount} أصناف من {cartGroupedByStore.length} متاجر)
            </span>
            <span>{subtotal} {currentCurrency}</span>
          </button>
        </div>
      )}

      {/* نافذة سلة المشتريات */}
      {showCart && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-sm flex items-center gap-1.5">
                <ShoppingBag className="w-4 h-4 text-emerald-600" /> سلة المشتريات ({totalItemsCount})
              </h3>
              <div className="flex items-center gap-3">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { if (confirm("هل تريد إفراغ سلة المشتريات؟")) setCart([]); }}
                    className="text-xs text-red-600 font-bold hover:underline"
                  >
                    إفراغ السلة
                  </button>
                )}
                <button type="button" onClick={() => setShowCart(false)} className="text-xs text-gray-500 font-bold">إغلاق</button>
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400">سلة المشتريات فارغة حالياً</div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {cartGroupedByStore.map((grp) => (
                    <div key={grp.storeId} className="bg-gray-50 p-3 rounded-2xl border border-gray-100 space-y-2">
                      <div className="flex items-center justify-between text-xs font-extrabold text-emerald-800 border-b border-gray-200 pb-1">
                        <span>متجر: {grp.storeName}</span>
                        <span>{grp.storeSubtotal} {currentCurrency}</span>
                      </div>
                      {grp.items.map((item) => (
                        <div key={item.id} className="flex items-center justify-between text-xs">
                          <span className="font-bold text-gray-800">{item.name}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-gray-600">{item.price * item.quantity}</span>
                            <div className="flex items-center gap-1.5 bg-white border px-2 py-0.5 rounded-lg">
                              <button type="button" onClick={() => updateQty(item.id, -1)} className="text-red-500 font-bold">-</button>
                              <span className="font-extrabold">{item.quantity}</span>
                              <button type="button" onClick={() => updateQty(item.id, 1)} className="text-emerald-600 font-bold">+</button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="bg-emerald-50 p-3 rounded-xl flex justify-between items-center text-xs font-extrabold text-emerald-900">
                  <span>إجمالي قيمة الأصناف:</span>
                  <span>{subtotal} {currentCurrency}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => { setShowCart(false); setActiveStore(null); }}
                    className="py-3 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                  >
                    + متابعة التسوق
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCart(false); setShowCheckout(true); }}
                    className="py-3 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700"
                  >
                    تأكيد الشراء
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* نافذة تأكيد الشراء المباشر: إدخال الاسم ورقم الهاتف والعنوان والموقع على الخريطة */}
      {showCustomDelivery && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-sm text-amber-700">طلب مندوب توصيل خاص (من مكان لآخر)</h3>
              <button type="button" onClick={() => setShowCustomDelivery(false)} className="text-xs text-gray-500 font-bold">إغلاق</button>
            </div>

            <form onSubmit={handlePlaceCustomDelivery} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="الاسم الكامل"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="رقم الهاتف للتواصل (إلزامي)"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm"
                />
              </div>

              <input
                type="text"
                required
                placeholder="من أين يستلم المندوب الطلب؟ (نقطة الانطلاق / اسم المحل / الحي)"
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                className="w-full px-3 py-2.5 border border-amber-200 bg-amber-50/30 rounded-xl text-sm"
              />

              <textarea
                required
                rows={2}
                placeholder="ما هو الغرض المطلوب توصيله أو شراؤه بالتفصيل؟"
                value={customDetails}
                onChange={(e) => setCustomDetails(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />

              <div>
                <label className="block text-xs font-bold mb-1">اختر منطقة التسليم (اختياري):</label>
                <select
                  value={selectedZoneId}
                  onChange={(e) => setSelectedZoneId(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm bg-white"
                >
                  <option value="">-- بدون تحديد منطقة (اختياري) --</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} (أجرة التوصيل: {z.delivery_fee} {currentCurrency})
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                required
                placeholder="عنوان التسليم بالتفصيل (إلى أين يصل المندوب؟)"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="w-full px-3 py-2.5 border rounded-xl text-sm"
              />

              <MapPicker position={mapPos} setPosition={setMapPos} />

              <div className="bg-amber-50 p-3 rounded-xl flex justify-between items-center text-xs font-extrabold text-amber-900">
                <span>أجرة التوصيل المقدرة:</span>
                <span>{baseDeliveryFee} {currentCurrency}</span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-amber-600 text-white font-extrabold py-3.5 rounded-2xl text-sm hover:bg-amber-700 transition"
              >
                {submitting ? "جاري إرسال الطلب..." : "اطلب المندوب الآن"}
              </button>
            </form>
          </div>
        </div>
      )}

      {showCheckout && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-sm">تأكيد الشراء وتحديد رقم الهاتف والموقع</h3>
              <button type="button" onClick={() => setShowCheckout(false)} className="text-xs text-gray-500 font-bold">إغلاق</button>
            </div>

            <form onSubmit={handlePlaceOrder} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="الاسم الكامل"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="رقم الهاتف للتواصل (إلزامي)"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">اختر المنطقة / الحي (اختياري):</label>
                <select
                  value={selectedZoneId}
                  onChange={(e) => setSelectedZoneId(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm bg-white"
                >
                  <option value="">-- بدون تحديد منطقة (اختياري) --</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} (توصيل: {z.delivery_fee} {currentCurrency})
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                required
                placeholder="العنوان بالتفصيل (الشارع، البناء، أقرب معلم...)"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="w-full px-3 py-2.5 border rounded-xl text-sm"
              />

              <MapPicker position={mapPos} setPosition={setMapPos} />

              <input
                type="text"
                placeholder="ملاحظات إضافية للمتاجر أو المندوب (اختياري)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />

              <div className="bg-emerald-50/70 p-3.5 rounded-2xl space-y-1.5 text-xs border border-emerald-100">
                <div className="flex justify-between"><span>قيمة الأصناف ({cartGroupedByStore.length} متاجر):</span><b>{subtotal} {currentCurrency}</b></div>
                <div className="flex justify-between"><span>أجرة التوصيل:</span><b>{deliveryFee} {currentCurrency}</b></div>
                <div className="flex justify-between text-sm font-extrabold text-emerald-800 pt-1.5 border-t border-emerald-200">
                  <span>المجموع الكلي (نقداً عند التسليم):</span>
                  <span>{totalAmount} {currentCurrency}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-emerald-600 text-white font-extrabold py-3.5 rounded-2xl text-sm hover:bg-emerald-700 transition"
              >
                {submitting ? 'جاري إرسال الطلب...' : 'إرسال الطلب الآن'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
