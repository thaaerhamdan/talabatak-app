import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import MapPicker from '../components/MapPicker';
import { Search, ShoppingBag, Store, Image as ImageIcon, Plus, Minus, ArrowRight, Clock, CheckCircle2, MapPin } from 'lucide-react';

const CATEGORIES = [
  { id: 'all', label: 'الكل' },
  { id: 'restaurants', label: 'مطاعم' },
  { id: 'grocery', label: 'بقالة' },
  { id: 'pharmacy', label: 'صيدلية' },
  { id: 'electronics', label: 'إلكترونيات' },
  { id: 'gifts', label: 'هدايا' },
];

export default function CustomerApp({ profile }) {
  const [cities, setCities] = useState([]);
  const [selectedCityId, setSelectedCityId] = useState('');
  const [zones, setZones] = useState([]);
  const [stores, setStores] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // عرض تفاصيل متجر محدد
  const [activeStore, setActiveStore] = useState(null);
  const [storeTab, setStoreTab] = useState('menu');
  const [products, setProducts] = useState([]);
  const [gallery, setGallery] = useState([]);

  // السلة وإتمام الطلب
  const [cart, setCart] = useState([]);
  const [showCheckout, setShowCheckout] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [notes, setNotes] = useState('');
  const [mapPos, setMapPos] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // طلباتي السابقة والحالية
  const [viewMode, setViewMode] = useState('browse');
  const [myOrders, setMyOrders] = useState([]);

  useEffect(() => {
    const init = async () => {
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

  const loadMyOrders = async () => {
    const { data } = await supabase
      .from('orders')
      .select('*, stores(name), cities(currency), order_items(*)')
      .eq('customer_id', profile.id)
      .order('created_at', { ascending: false });
    if (data) setMyOrders(data);
  };

  useEffect(() => {
    if (viewMode === 'orders') loadMyOrders();
  }, [viewMode]);

  const openStore = async (store) => {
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

  const addToCart = (product) => {
    if (!activeStore.is_open) return alert('عذراً، هذا المتجر مغلق حالياً.');
    if (cart.length > 0 && cart[0].store_id !== activeStore.id) {
      if (!confirm('تحتوي سلتك على أصناف من متجر آخر. هل تريد إفراغ السلة والبدء من هذا المتجر؟')) return;
      setCart([{ ...product, quantity: 1 }]);
      return;
    }
    setCart((prev) => {
      const exists = prev.find((i) => i.id === product.id);
      if (exists) return prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQty = (productId, delta) => {
    setCart((prev) =>
      prev
        .map((i) => (i.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const subtotal = cart.reduce((acc, i) => acc + Number(i.price) * i.quantity, 0);
  const selectedZone = zones.find((z) => z.id === selectedZoneId);
  const deliveryFee = Number(selectedZone?.delivery_fee || 0);
  const totalAmount = subtotal + deliveryFee;

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!deliveryAddress.trim() || !customerPhone.trim()) return alert('يرجى إدخال العنوان ورقم الهاتف.');

    setSubmitting(true);
    try {
      const commissionAmount = (subtotal * Number(activeStore.commission_rate || 10)) / 100;

      const { data: order, error } = await supabase
        .from('orders')
        .insert({
          customer_id: profile.id,
          store_id: activeStore.id,
          city_id: activeStore.city_id || selectedCityId || null,
          zone_id: selectedZoneId || null,
          delivery_address: deliveryAddress,
          customer_phone: customerPhone,
          lat: mapPos?.lat || null,
          lng: mapPos?.lng || null,
          subtotal,
          delivery_fee: deliveryFee,
          total_amount: totalAmount,
          commission_amount: commissionAmount,
          notes,
        })
        .select()
        .single();

      if (error) throw error;

      const itemsToInsert = cart.map((item) => ({
        order_id: order.id,
        product_id: item.id,
        product_name: item.name,
        quantity: item.quantity,
        unit_price: item.price,
      }));
      await supabase.from('order_items').insert(itemsToInsert);

      // إشعار فوري للتاجر بوصول طلب جديد
      await supabase.from('notifications').insert({
        user_id: activeStore.owner_id,
        title: `طلب جديد #${order.order_number}!`,
        message: `لديك طلب جديد بقيمة ${subtotal} ${activeStore.cities?.currency || ''} من ${profile.full_name}`,
        type: 'order',
        related_id: order.id,
      });

      setCart([]);
      setShowCheckout(false);
      setActiveStore(null);
      setViewMode('orders');
      alert('تم إرسال طلبك بنجاح! يمكنك متابعة حالته الآن.');
    } catch (err) {
      alert('حدث خطأ أثناء إرسال الطلب: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredStores = stores.filter((s) => {
    const matchCity = !selectedCityId || s.city_id === selectedCityId;
    const matchCat = selectedCategory === 'all' || s.category === selectedCategory;
    const matchSearch = s.name.toLowerCase().includes(searchQuery.toLowerCase());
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
    <div className="max-w-4xl mx-auto p-4 pb-24 space-y-5">
      {/* شريط التنقل العلوي للزبون */}
      <div className="bg-white p-3 rounded-2xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-600" />
          <select
            value={selectedCityId}
            onChange={(e) => { setSelectedCityId(e.target.value); setActiveStore(null); }}
            className="text-xs font-extrabold text-gray-800 bg-gray-100 px-3 py-2 rounded-xl focus:outline-none"
          >
            {cities.length === 0 && <option value="">لا توجد مدن مضافة بعد</option>}
            {cities.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => { setViewMode('browse'); setActiveStore(null); }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${viewMode === 'browse' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            تصفح المتاجر
          </button>
          <button
            onClick={() => setViewMode('orders')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${viewMode === 'orders' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            طلباتي
          </button>
        </div>
      </div>

      {viewMode === 'orders' ? (
        <div className="space-y-3">
          <h2 className="font-extrabold text-base text-gray-900">تتبع طلباتي</h2>
          {myOrders.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لم تقم بأي طلبات حتى الآن</div>
          ) : (
            myOrders.map((o) => (
              <div key={o.id} className="bg-white p-4 rounded-2xl border shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm">طلب #{o.order_number} • {o.stores?.name}</span>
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
        /* واجهة المتجر من الداخل */
        <div className="space-y-4">
          <button
            onClick={() => setActiveStore(null)}
            className="text-xs font-bold text-gray-600 flex items-center gap-1 hover:text-emerald-600"
          >
            <ArrowRight className="w-4 h-4" /> العودة لقائمة المتاجر
          </button>

          <div className="bg-white rounded-2xl border overflow-hidden shadow-sm">
            <div className="h-44 bg-gray-200 relative">
              {activeStore.banner_url ? (
                <img src={activeStore.banner_url} alt={activeStore.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gradient-to-r from-emerald-600 to-teal-700 flex items-center justify-center text-white font-bold">
                  {activeStore.name}
                </div>
              )}
            </div>
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {activeStore.logo_url && <img src={activeStore.logo_url} alt="logo" className="w-14 h-14 rounded-xl object-cover border" />}
                <div>
                  <h2 className="text-lg font-extrabold text-gray-900">{activeStore.name}</h2>
                  <p className="text-xs text-gray-500">{activeStore.description}</p>
                </div>
              </div>
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${activeStore.is_open ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                {activeStore.is_open ? 'مفتوح' : 'مغلق'}
              </span>
            </div>

            <div className="flex border-t">
              <button
                onClick={() => setStoreTab('menu')}
                className={`flex-1 py-3 text-xs font-bold flex items-center justify-center gap-1.5 ${storeTab === 'menu' ? 'border-b-2 border-emerald-600 text-emerald-600' : 'text-gray-500'}`}
              >
                <Store className="w-4 h-4" /> قائمة الأصناف ({products.length})
              </button>
              <button
                onClick={() => setStoreTab('gallery')}
                className={`flex-1 py-3 text-xs font-bold flex items-center justify-center gap-1.5 ${storeTab === 'gallery' ? 'border-b-2 border-emerald-600 text-emerald-600' : 'text-gray-500'}`}
              >
                <ImageIcon className="w-4 h-4" /> صور المتجر ({gallery.length})
              </button>
            </div>
          </div>

          {storeTab === 'menu' ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {products.map((p) => {
                const inCart = cart.find((i) => i.id === p.id);
                return (
                  <div key={p.id} className="bg-white p-3.5 rounded-2xl border flex items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-3">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="w-16 h-16 rounded-xl object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-extrabold text-sm flex-shrink-0">
                          {p.name.slice(0, 2)}
                        </div>
                      )}
                      <div>
                        <h4 className="font-bold text-sm text-gray-900">{p.name}</h4>
                        {p.description && <p className="text-[11px] text-gray-500 line-clamp-1">{p.description}</p>}
                        <div className="text-xs font-extrabold text-emerald-600 mt-1">
                          {p.price} {activeStore.cities?.currency}
                        </div>
                      </div>
                    </div>

                    {inCart ? (
                      <div className="flex items-center gap-2 bg-emerald-50 px-2 py-1 rounded-xl">
                        <button onClick={() => updateQty(p.id, 1)} className="p-1 text-emerald-700"><Plus className="w-4 h-4" /></button>
                        <span className="text-xs font-extrabold">{inCart.quantity}</span>
                        <button onClick={() => updateQty(p.id, -1)} className="p-1 text-emerald-700"><Minus className="w-4 h-4" /></button>
                      </div>
                    ) : (
                      <button
                        onClick={() => addToCart(p)}
                        className="bg-emerald-600 text-white p-2 rounded-xl hover:bg-emerald-700 transition"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {gallery.length === 0 ? (
                <div className="col-span-full bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لم يضف المتجر صوراً إضافية بعد</div>
              ) : (
                gallery.map((g) => (
                  <img key={g.id} src={g.image_url} alt="store" className="w-full h-40 object-cover rounded-2xl border" />
                ))
              )}
            </div>
          )}
        </div>
      ) : (
        /* الصفحة الرئيسية للزبون (البحث، التصنيفات، المتاجر) */
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
            <input
              type="text"
              placeholder="ابحث عن مطعم، سوبرماركت، صيدلية..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pr-10 pl-4 py-3 bg-white border border-gray-200 rounded-2xl text-sm shadow-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition ${selectedCategory === cat.id ? 'bg-emerald-600 text-white shadow' : 'bg-white text-gray-700 border'}`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {filteredStores.length === 0 ? (
              <div className="col-span-full bg-white p-10 rounded-2xl text-center text-xs text-gray-400 border">
                لا توجد متاجر متاحة في هذه المدينة أو القسم حالياً
              </div>
            ) : (
              filteredStores.map((store) => (
                <div
                  key={store.id}
                  onClick={() => openStore(store)}
                  className="bg-white rounded-2xl border overflow-hidden shadow-sm hover:shadow-md transition cursor-pointer"
                >
                  <div className="h-36 bg-gray-100 relative">
                    {store.banner_url ? (
                      <img src={store.banner_url} alt={store.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-r from-emerald-500 to-teal-600 flex items-center justify-center text-white font-extrabold">
                        {store.name}
                      </div>
                    )}
                    {!store.is_open && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white font-bold text-xs">
                        مغلق حالياً
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 flex items-center gap-3">
                    {store.logo_url && <img src={store.logo_url} alt="logo" className="w-12 h-12 rounded-xl object-cover border" />}
                    <div>
                      <h3 className="font-extrabold text-sm text-gray-900">{store.name}</h3>
                      <p className="text-xs text-gray-500 line-clamp-1">{store.description || store.cities?.name}</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* زر السلة العائم */}
      {cart.length > 0 && !showCheckout && (
        <div className="fixed bottom-4 left-4 right-4 max-w-4xl mx-auto z-30">
          <button
            onClick={() => setShowCheckout(true)}
            className="w-full bg-emerald-600 text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between font-extrabold text-sm hover:bg-emerald-700 transition"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5" /> عرض السلة وإتمام الطلب ({cart.reduce((a, b) => a + b.quantity, 0)} أصناف)
            </span>
            <span>{subtotal} {activeStore?.cities?.currency}</span>
          </button>
        </div>
      )}

      {/* نافذة إتمام الطلب والخريطة */}
      {showCheckout && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-extrabold text-base">إتمام الطلب (الدفع نقداً عند الاستلام)</h3>
              <button onClick={() => setShowCheckout(false)} className="text-xs text-gray-500 font-bold">إغلاق</button>
            </div>

            <form onSubmit={handlePlaceOrder} className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">اختر المنطقة / الحي:</label>
                <select
                  required
                  value={selectedZoneId}
                  onChange={(e) => setSelectedZoneId(e.target.value)}
                  className="w-full px-3 py-2.5 border rounded-xl text-sm bg-white"
                >
                  <option value="">-- اختر المنطقة لتحديد أجرة التوصيل --</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} (توصيل: {z.delivery_fee} {activeStore?.cities?.currency})
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                required
                placeholder="العنوان بالتفصيل (الشارع، البناء، الطابق...)"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                className="w-full px-3 py-2.5 border rounded-xl text-sm"
              />

              <input
                type="tel"
                required
                placeholder="رقم الهاتف للتواصل"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3 py-2.5 border rounded-xl text-sm"
              />

              <MapPicker position={mapPos} setPosition={setMapPos} />

              <input
                type="text"
                placeholder="ملاحظات إضافية للمتجر أو المندوب (اختياري)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm"
              />

              <div className="bg-gray-50 p-3.5 rounded-2xl space-y-1.5 text-xs">
                <div className="flex justify-between"><span>قيمة الأصناف:</span><b>{subtotal} {activeStore?.cities?.currency}</b></div>
                <div className="flex justify-between"><span>أجرة التوصيل:</span><b>{deliveryFee} {activeStore?.cities?.currency}</b></div>
                <div className="flex justify-between text-sm font-extrabold text-emerald-700 pt-1.5 border-t">
                  <span>المجموع الكلي (نقداً عند التسليم):</span>
                  <span>{totalAmount} {activeStore?.cities?.currency}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-emerald-600 text-white font-extrabold py-3.5 rounded-2xl text-sm hover:bg-emerald-700 transition"
              >
                {submitting ? 'جاري إرسال الطلب...' : 'تأكيد وإرسال الطلب الآن'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
