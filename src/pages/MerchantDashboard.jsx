import React, { useState, useEffect } from 'react';
import { supabase, uploadImage } from '../lib/supabase';
import { Store, Package, Image as ImageIcon, BellRing, Plus, Trash2, CheckCircle2, Power } from 'lucide-react';

export default function MerchantDashboard({ profile }) {
  const [store, setStore] = useState(null);
  const [cities, setCities] = useState([]);
  const [products, setProducts] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [orders, setOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('orders');
  const [loading, setLoading] = useState(true);

  // حقول إنشاء / تعديل المتجر
  const [storeName, setStoreName] = useState('');
  const [category, setCategory] = useState('restaurants');
  const [cityId, setCityId] = useState('');
  const [description, setDescription] = useState('');
  const [logoFile, setLogoFile] = useState(null);
  const [bannerFile, setBannerFile] = useState(null);

  // حقول إضافة منتج (الصورة اختيارية)
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodFile, setProdFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadMerchantData = async () => {
    setLoading(true);
    const { data: citiesData } = await supabase.from('cities').select('*').eq('is_active', true);
    if (citiesData) setCities(citiesData);

    const { data: storeData } = await supabase
      .from('stores')
      .select('*, cities(name, currency)')
      .eq('owner_id', profile.id)
      .maybeSingle();

    if (storeData) {
      setStore(storeData);
      setStoreName(storeData.name);
      setCategory(storeData.category);
      setCityId(storeData.city_id || '');
      setDescription(storeData.description || '');

      const [pRes, gRes, oRes] = await Promise.all([
        supabase.from('products').select('*').eq('store_id', storeData.id).order('created_at', { ascending: false }),
        supabase.from('store_gallery').select('*').eq('store_id', storeData.id).order('created_at', { ascending: false }),
        supabase.from('orders').select('*, order_items(*), profiles!orders_customer_id_fkey(full_name)').eq('store_id', storeData.id).order('created_at', { ascending: false }),
      ]);
      if (pRes.data) setProducts(pRes.data);
      if (gRes.data) setGallery(gRes.data);
      if (oRes.data) setOrders(oRes.data);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadMerchantData();
  }, [profile.id]);

  // الاستماع الفوري للطلبات الجديدة
  useEffect(() => {
    if (!store?.id) return;
    const channel = supabase
      .channel(`store-orders-${store.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${store.id}` },
        () => loadMerchantData()
      )
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [store?.id]);

  if (!profile.is_approved) {
    return (
      <div className="max-w-md mx-auto mt-10 p-6 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-2">
        <h2 className="font-extrabold text-amber-800 text-lg">حسابك بانتظار موافقة الإدارة</h2>
        <p className="text-xs text-amber-700 leading-relaxed">
          تم استلام طلب تسجيلك كتاجر بنجاح. سيصلك إشعار فوري داخل التطبيق فور قيام الإدارة بتفعيل حسابك.
        </p>
      </div>
    );
  }

  const handleSaveStore = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      let logoUrl = store?.logo_url || null;
      let bannerUrl = store?.banner_url || null;
      if (logoFile) logoUrl = await uploadImage(logoFile, 'store-media');
      if (bannerFile) bannerUrl = await uploadImage(bannerFile, 'store-media');

      if (store) {
        await supabase.from('stores').update({
          name: storeName,
          category,
          city_id: cityId || null,
          description,
          logo_url: logoUrl,
          banner_url: bannerUrl,
        }).eq('id', store.id);
      } else {
        const { data: newStore, error } = await supabase.from('stores').insert({
          owner_id: profile.id,
          name: storeName,
          category,
          city_id: cityId || null,
          description,
          logo_url: logoUrl,
          banner_url: bannerUrl,
        }).select().single();
        if (error) throw error;

        // إشعار الإدارة لاعتماد المتجر
        const { data: admins } = await supabase.from('profiles').select('id').in('role', ['super_admin', 'moderator']);
        if (admins?.length) {
          await supabase.from('notifications').insert(
            admins.map((a) => ({
              user_id: a.id,
              title: 'متجر جديد بانتظار الاعتماد',
              message: `قام التاجر ${profile.full_name} بإنشاء متجر "${storeName}".`,
              type: 'approval',
              related_id: newStore.id,
            }))
          );
        }
      }
      setLogoFile(null);
      setBannerFile(null);
      alert('تم حفظ بيانات المتجر بنجاح!');
      loadMerchantData();
    } catch (err) {
      alert('خطأ: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleStoreOpen = async () => {
    await supabase.from('stores').update({ is_open: !store.is_open }).eq('id', store.id);
    loadMerchantData();
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      let imageUrl = null;
      if (prodFile) imageUrl = await uploadImage(prodFile, 'product-images');

      const { error } = await supabase.from('products').insert({
        store_id: store.id,
        name: prodName,
        description: prodDesc,
        price: Number(prodPrice),
        image_url: imageUrl,
      });
      if (error) throw error;
      setProdName('');
      setProdDesc('');
      setProdPrice('');
      setProdFile(null);
      loadMerchantData();
    } catch (err) {
      alert('خطأ في إضافة الصنف: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadGallery = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const url = await uploadImage(file, 'store-media');
      await supabase.from('store_gallery').insert({ store_id: store.id, image_url: url });
      loadMerchantData();
    } catch (err) {
      alert('خطأ في رفع الصورة: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const updateOrderStatus = async (order, nextStatus) => {
    await supabase.from('orders').update({ status: nextStatus }).eq('id', order.id);

    // إشعار الزبون بالتحديث
    const statusText = nextStatus === 'preparing' ? 'تم قبول طلبك وجاري تجهيزه' : 'طلبك جاهز بانتظار مندوب التوصيل';
    await supabase.from('notifications').insert({
      user_id: order.customer_id,
      title: `تحديث الطلب #${order.order_number}`,
      message: `${statusText} من متجر ${store.name}`,
      type: 'order',
      related_id: order.id,
    });

    // عند تجهيز الطلب، إشعار المناديب المعتمدين في نفس المدينة
    if (nextStatus === 'ready' && store.city_id) {
      const { data: drivers } = await supabase
        .from('profiles')
        .select('id')
        .eq('role', 'driver')
        .eq('is_approved', true)
        .eq('city_id', store.city_id);

      if (drivers?.length) {
        await supabase.from('notifications').insert(
          drivers.map((d) => ({
            user_id: d.id,
            title: 'طلب توصيل جديد جاهز للاستلام!',
            message: `طلب #${order.order_number} من "${store.name}" - أجرة التوصيل: ${order.delivery_fee}`,
            type: 'order',
            related_id: order.id,
          }))
        );
      }
    }
    loadMerchantData();
  };

  if (loading) return <div className="p-8 text-center text-sm text-gray-500">جاري تحميل بيانات المتجر...</div>;

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-6">
      {!store ? (
        <div className="bg-white p-6 rounded-2xl shadow-sm border space-y-4">
          <h2 className="text-lg font-extrabold text-gray-900">أنشئ واجهة متجرك الآن</h2>
          <p className="text-xs text-gray-500">أدخل بيانات متجرك وارفع صورة الواجهة الرئيسية والشعار ليظهر للزبائن.</p>
          <form onSubmit={handleSaveStore} className="space-y-4">
            <input type="text" required placeholder="اسم المتجر" value={storeName} onChange={(e) => setStoreName(e.target.value)} className="w-full px-3 py-2.5 border rounded-xl text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2.5 border rounded-xl text-sm bg-white">
                <option value="restaurants">مطاعم ووجبات</option>
                <option value="grocery">بقالة وسوبرماركت</option>
                <option value="pharmacy">صيدلية</option>
                <option value="electronics">إلكترونيات</option>
                <option value="gifts">هدايا وزهور</option>
                <option value="other">أخرى</option>
              </select>
              <select required value={cityId} onChange={(e) => setCityId(e.target.value)} className="px-3 py-2.5 border rounded-xl text-sm bg-white">
                <option value="">اختر المدينة</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <textarea placeholder="وصف مختصر للمتجر..." value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" rows={2} />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="border-2 border-dashed p-3 rounded-xl text-center cursor-pointer hover:bg-gray-50">
                <span className="block font-bold mb-1">صورة واجهة المتجر الرئيسية</span>
                <input type="file" accept="image/*" onChange={(e) => setBannerFile(e.target.files[0])} className="text-[10px]" />
              </label>
              <label className="border-2 border-dashed p-3 rounded-xl text-center cursor-pointer hover:bg-gray-50">
                <span className="block font-bold mb-1">شعار المتجر (Logo)</span>
                <input type="file" accept="image/*" onChange={(e) => setLogoFile(e.target.files[0])} className="text-[10px]" />
              </label>
            </div>
            <button type="submit" disabled={saving} className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl">
              {saving ? 'جاري الحفظ...' : 'حفظ وإرسال للاعتماد'}
            </button>
          </form>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl shadow-sm border overflow-hidden">
            <div className="h-36 bg-gray-200 relative">
              {store.banner_url ? (
                <img src={store.banner_url} alt={store.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">بدون صورة واجهة</div>
              )}
              <button
                onClick={toggleStoreOpen}
                className={`absolute top-3 left-3 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 shadow ${store.is_open ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}`}
              >
                <Power className="w-3.5 h-3.5" /> {store.is_open ? 'مفتوح الآن' : 'مغلق مؤقتاً'}
              </button>
            </div>

            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {store.logo_url && <img src={store.logo_url} alt="logo" className="w-14 h-14 rounded-xl object-cover border" />}
                <div>
                  <h2 className="font-extrabold text-gray-900 flex items-center gap-2">
                    {store.name}
                    {!store.is_approved && <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">بانتظار اعتماد الإدارة</span>}
                  </h2>
                  <p className="text-xs text-gray-500">
                    {store.cities?.name} • {store.billing_type === "monthly" 
                      ? `اشتراك شهري: ${store.monthly_fee} ${store.cities?.currency || ""} (ينتهي: ${store.subscription_expires_at ? new Date(store.subscription_expires_at).toLocaleDateString("ar-SY") : "غير محدد"})`
                      : `عمولة المنصة: ${store.commission_rate}%`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button onClick={() => setActiveTab('orders')} className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 ${activeTab === 'orders' ? 'bg-emerald-600 text-white' : 'bg-gray-100'}`}>
                  <BellRing className="w-4 h-4" /> الطلبات ({orders.length})
                </button>
                <button onClick={() => setActiveTab('products')} className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 ${activeTab === 'products' ? 'bg-emerald-600 text-white' : 'bg-gray-100'}`}>
                  <Package className="w-4 h-4" /> الأصناف ({products.length})
                </button>
                <button onClick={() => setActiveTab('gallery')} className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 ${activeTab === 'gallery' ? 'bg-emerald-600 text-white' : 'bg-gray-100'}`}>
                  <ImageIcon className="w-4 h-4" /> صور المتجر ({gallery.length})
                </button>
                <button onClick={() => setActiveTab('settings')} className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 ${activeTab === 'settings' ? 'bg-emerald-600 text-white' : 'bg-gray-100'}`}>
                  <Store className="w-4 h-4" /> إعدادات الواجهة
                </button>
              </div>
            </div>
          </div>

          {activeTab === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لا توجد طلبات واردة حالياً</div>
              ) : (
                orders.map((o) => (
                  <div key={o.id} className="bg-white p-4 rounded-2xl border shadow-sm space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm">طلب #{o.order_number} • {o.customer_name || o.profiles?.full_name || "زبون"}</span>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                        المطلوب من المندوب: {o.subtotal} {store.cities?.currency}
                      </span>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-xl space-y-1 text-xs">
                      {o.order_items?.map((item) => (
                        <div key={item.id} className="flex justify-between">
                          <span>{item.quantity}x {item.product_name}</span>
                          <span className="font-bold">{item.unit_price * item.quantity}</span>
                        </div>
                      ))}
                    </div>
                    {o.notes && <div className="text-xs text-amber-700 bg-amber-50 p-2 rounded-lg">ملاحظة الزبون: {o.notes}</div>}
                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-xs text-gray-500">الحالة: <b>{o.status}</b></span>
                      <div className="flex gap-2">
                        {o.status === 'pending' && (
                          <button onClick={() => updateOrderStatus(o, 'preparing')} className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold">
                            قبول وبدء التجهيز
                          </button>
                        )}
                        {o.status === 'preparing' && (
                          <button onClick={() => updateOrderStatus(o, 'ready')} className="bg-blue-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> جاهز لاستلام المندوب
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'products' && (
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white p-5 rounded-2xl border space-y-3">
                <h3 className="font-bold text-sm">إضافة صنف / منتج جديد</h3>
                <form onSubmit={handleAddProduct} className="space-y-3">
                  <input type="text" required placeholder="اسم الصنف" value={prodName} onChange={(e) => setProdName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  <input type="number" required placeholder={`السعر (${store.cities?.currency || ''})`} value={prodPrice} onChange={(e) => setProdPrice(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  <input type="text" placeholder="وصف الصنف (اختياري)" value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                  <label className="block border border-dashed p-3 rounded-xl text-xs text-gray-600 cursor-pointer">
                    <span className="font-bold block mb-1">صورة الصنف (حقل اختياري):</span>
                    <input type="file" accept="image/*" onChange={(e) => setProdFile(e.target.files[0])} />
                  </label>
                  <button type="submit" disabled={saving} className="w-full bg-emerald-600 text-white py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1">
                    <Plus className="w-4 h-4" /> {saving ? 'جاري الإضافة...' : 'إضافة الصنف للقائمة'}
                  </button>
                </form>
              </div>

              <div className="bg-white p-5 rounded-2xl border space-y-3">
                <h3 className="font-bold text-sm">قائمة الأصناف الحالية</h3>
                <div className="divide-y max-h-96 overflow-y-auto">
                  {products.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {p.image_url ? (
                          <img src={p.image_url} alt={p.name} className="w-12 h-12 rounded-xl object-cover" />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs">
                            {p.name.slice(0, 2)}
                          </div>
                        )}
                        <div>
                          <div className="font-bold text-sm">{p.name}</div>
                          <div className="text-xs text-emerald-600 font-bold">{p.price} {store.cities?.currency}</div>
                        </div>
                      </div>
                      <button
                        onClick={async () => { await supabase.from('products').delete().eq('id', p.id); loadMerchantData(); }}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-xl"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gallery' && (
            <div className="bg-white p-5 rounded-2xl border space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm">معرض صور المتجر (يراها الزبائن)</h3>
                  <p className="text-xs text-gray-500">ارفع صوراً حقيقية من داخل متجرك أو مطبخك لزيادة ثقة الزبائن</p>
                </div>
                <label className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold cursor-pointer">
                  {saving ? 'جاري الرفع...' : '+ رفع صورة جديدة'}
                  <input type="file" accept="image/*" onChange={handleUploadGallery} className="hidden" />
                </label>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {gallery.map((img) => (
                  <div key={img.id} className="relative group rounded-xl overflow-hidden border h-32">
                    <img src={img.image_url} alt="store" className="w-full h-full object-cover" />
                    <button
                      onClick={async () => { await supabase.from('store_gallery').delete().eq('id', img.id); loadMerchantData(); }}
                      className="absolute top-2 right-2 bg-red-600 text-white p-1.5 rounded-lg opacity-90"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="bg-white p-5 rounded-2xl border">
              <form onSubmit={handleSaveStore} className="space-y-4">
                <h3 className="font-bold text-sm">تحديث واجهة وصور المتجر</h3>
                <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" />
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm" rows={2} />
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="border-2 border-dashed p-3 rounded-xl text-center cursor-pointer">
                    <span className="block font-bold mb-1">تغيير صورة الواجهة الرئيسية</span>
                    <input type="file" accept="image/*" onChange={(e) => setBannerFile(e.target.files[0])} className="text-[10px]" />
                  </label>
                  <label className="border-2 border-dashed p-3 rounded-xl text-center cursor-pointer">
                    <span className="block font-bold mb-1">تغيير الشعار (Logo)</span>
                    <input type="file" accept="image/*" onChange={(e) => setLogoFile(e.target.files[0])} className="text-[10px]" />
                  </label>
                </div>
                <button type="submit" disabled={saving} className="bg-emerald-600 text-white px-6 py-2.5 rounded-xl text-xs font-bold">
                  {saving ? 'جاري التحديث...' : 'حفظ التعديلات'}
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
