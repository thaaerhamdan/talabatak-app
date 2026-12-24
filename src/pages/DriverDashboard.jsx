import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import MapPicker from '../components/MapPicker';
import { Bike, Phone, CheckCircle, Navigation, DollarSign, PackageCheck } from 'lucide-react';

export default function DriverDashboard({ profile }) {
  const [availableOrders, setAvailableOrders] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('available');
  const [loading, setLoading] = useState(true);

  const loadDriverOrders = async () => {
    setLoading(true);
    // الطلبات الجاهزة التي لم يأخذها مندوب بعد
    let query = supabase
      .from('orders')
      .select('*, stores(name, commission_rate), zones(name), cities(currency), profiles!orders_customer_id_fkey(full_name)')
      .eq('status', 'ready')
      .is('driver_id', null)
      .order('created_at', { ascending: false });

    if (profile.city_id) {
      query = query.eq('city_id', profile.city_id);
    }

    const { data: avail } = await query;
    if (avail) setAvailableOrders(avail);

    // طلباتي الحالية والمكتملة
    const { data: mine } = await supabase
      .from('orders')
      .select('*, stores(name), zones(name), cities(currency), profiles!orders_customer_id_fkey(full_name), order_items(*)')
      .eq('driver_id', profile.id)
      .order('created_at', { ascending: false });

    if (mine) setMyOrders(mine);
    setLoading(false);
  };

  useEffect(() => {
    if (!profile.is_approved) return;
    loadDriverOrders();

    const channel = supabase
      .channel(`driver-orders-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        loadDriverOrders();
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [profile.id, profile.is_approved]);

  if (!profile.is_approved) {
    return (
      <div className="max-w-md mx-auto mt-10 p-6 bg-amber-50 border border-amber-200 rounded-2xl text-center space-y-2">
        <h2 className="font-extrabold text-amber-800 text-lg">حسابك كمندوب بانتظار موافقة الإدارة</h2>
        <p className="text-xs text-amber-700 leading-relaxed">
          تم استلام طلب انضمامك بنجاح. سيصلك إشعار فوري داخل التطبيق فور تفعيل حسابك من قبل الإدارة.
        </p>
      </div>
    );
  }

  const acceptOrder = async (order) => {
    const { error } = await supabase
      .from('orders')
      .update({ driver_id: profile.id })
      .eq('id', order.id)
      .is('driver_id', null);

    if (error) return alert('عذراً، تم أخذ هذا الطلب من قبل مندوب آخر.');

    await supabase.from('notifications').insert({
      user_id: order.customer_id,
      title: `تم تعيين مندوب لطلبك #${order.order_number}`,
      message: `المندوب ${profile.full_name} في طريقه إلى متجر ${order.stores?.name} لاستلام طلبك.`,
      type: 'order',
      related_id: order.id,
    });

    setActiveTab('my_orders');
    loadDriverOrders();
  };

  const confirmPickupFromStore = async (order) => {
    await supabase
      .from('orders')
      .update({ status: 'picked_up', store_paid_by_driver: true })
      .eq('id', order.id);

    await supabase.from('notifications').insert({
      user_id: order.customer_id,
      title: `طلبك #${order.order_number} في الطريق إليك!`,
      message: `استلم المندوب طلبك من ${order.stores?.name} وهو متوجه لموقعك الآن.`,
      type: 'order',
      related_id: order.id,
    });

    loadDriverOrders();
  };

  const confirmDelivered = async (order) => {
    await supabase
      .from('orders')
      .update({ status: 'delivered' })
      .eq('id', order.id);

    await supabase.from('notifications').insert({
      user_id: order.customer_id,
      title: `تم توصيل طلبك #${order.order_number} بنجاح`,
      message: 'شكراً لاستخدامك تطبيق طلباتك! نتمنى لك يوماً سعيداً.',
      type: 'order',
      related_id: order.id,
    });

    loadDriverOrders();
  };

  const activeDeliveries = myOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const completedDeliveries = myOrders.filter((o) => o.status === 'delivered');
  const totalEarnings = completedDeliveries.reduce((acc, o) => acc + Number(o.delivery_fee || 0), 0);

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-5">
      <div className="bg-white p-4 rounded-2xl border shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
            <Bike className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-extrabold text-gray-900">لوحة مندوب التوصيل</h2>
            <p className="text-xs text-gray-500">أرباح التوصيل المكتملة: <b className="text-emerald-600">{totalEarnings.toLocaleString()}</b></p>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('available')}
            className={`px-3 py-2 rounded-xl text-xs font-bold ${activeTab === 'available' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            طلبات متاحة ({availableOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('my_orders')}
            className={`px-3 py-2 rounded-xl text-xs font-bold ${activeTab === 'my_orders' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            مهامي الحالية ({activeDeliveries.length})
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-3 py-2 rounded-xl text-xs font-bold ${activeTab === 'history' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            السجل ({completedDeliveries.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center p-8 text-xs text-gray-400">جاري تحديث الطلبات...</div>
      ) : activeTab === 'available' ? (
        <div className="space-y-3">
          {availableOrders.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لا توجد طلبات جاهزة للتوصيل حالياً</div>
          ) : (
            availableOrders.map((o) => (
              <div key={o.id} className="bg-white p-4 rounded-2xl border shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm text-gray-900">طلب #{o.order_number} • {o.stores?.name}</span>
                  <span className="bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full text-xs font-extrabold">
                    أجرة التوصيل: {o.delivery_fee} {o.cities?.currency}
                  </span>
                </div>
                <div className="text-xs text-gray-600 space-y-1">
                  <div><b>المنطقة:</b> {o.zones?.name || 'غير محدد'} — {o.delivery_address}</div>
                  <div><b>تدفع للمتجر نقداً:</b> {o.subtotal} {o.cities?.currency} | <b>تقبض من الزبون:</b> {o.total_amount} {o.cities?.currency}</div>
                </div>
                <button
                  onClick={() => acceptOrder(o)}
                  className="w-full bg-emerald-600 text-white font-bold py-2.5 rounded-xl text-xs hover:bg-emerald-700 transition"
                >
                  قبول مهمة التوصيل الآن
                </button>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'my_orders' ? (
        <div className="space-y-4">
          {activeDeliveries.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">ليس لديك مهام توصيل جارية حالياً</div>
          ) : (
            activeDeliveries.map((o) => (
              <div key={o.id} className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <div className="font-extrabold text-base text-gray-900">طلب #{o.order_number} من {o.stores?.name}</div>
                    <div className="text-xs text-gray-500">الزبون: {o.profiles?.full_name}</div>
                  </div>
                  <a
                    href={`tel:${o.customer_phone}`}
                    className="bg-blue-50 text-blue-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Phone className="w-4 h-4" /> اتصال ({o.customer_phone})
                  </a>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-amber-50 p-3 rounded-xl border border-amber-100">
                    <div className="text-amber-700">1. تدفع للمتجر نقداً:</div>
                    <div className="text-base font-extrabold text-amber-900 mt-0.5">{o.subtotal} {o.cities?.currency}</div>
                  </div>
                  <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-100">
                    <div className="text-emerald-700">2. تقبض من الزبون عند التوصيل:</div>
                    <div className="text-base font-extrabold text-emerald-900 mt-0.5">{o.total_amount} {o.cities?.currency}</div>
                  </div>
                </div>

                <div className="text-xs text-gray-700 bg-gray-50 p-3 rounded-xl">
                  <b>العنوان:</b> {o.zones?.name} - {o.delivery_address}
                  {o.notes && <div className="text-amber-700 mt-1"><b>ملاحظات:</b> {o.notes}</div>}
                </div>

                {o.lat && o.lng && (
                  <MapPicker position={{ lat: o.lat, lng: o.lng }} readOnly={true} />
                )}

                {o.status === 'ready' && (
                  <button
                    onClick={() => confirmPickupFromStore(o)}
                    className="w-full bg-amber-600 text-white font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:bg-amber-700"
                  >
                    <PackageCheck className="w-4 h-4" /> تم استلام الطلب ومحاسبة المتجر نقداً
                  </button>
                )}

                {o.status === 'picked_up' && (
                  <button
                    onClick={() => confirmDelivered(o)}
                    className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-700"
                  >
                    <CheckCircle className="w-4 h-4" /> تم تسليم الطلب وقبض المبلغ من الزبون
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white p-5 rounded-2xl border divide-y">
          {completedDeliveries.map((o) => (
            <div key={o.id} className="py-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-bold">طلب #{o.order_number} - {o.stores?.name}</div>
                <div className="text-gray-400">{new Date(o.created_at).toLocaleDateString('ar-SY')}</div>
              </div>
              <div className="font-extrabold text-emerald-600">+{o.delivery_fee} {o.cities?.currency}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
