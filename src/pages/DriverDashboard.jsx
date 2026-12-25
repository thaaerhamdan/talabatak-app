import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import MapPicker from '../components/MapPicker';
import { Bike, Phone, CheckCircle, PackageCheck, CheckSquare, Square, Layers } from 'lucide-react';

export default function DriverDashboard({ profile }) {
  const [availableOrders, setAvailableOrders] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('available');
  const [checkedItems, setCheckedItems] = useState({});
  const [loading, setLoading] = useState(true);

  const loadDriverOrders = async () => {
    setLoading(true);
    let query = supabase
      .from('orders')
      .select('*, stores(name, commission_rate), zones(name), cities(currency), profiles!orders_customer_id_fkey(full_name), order_items(*)')
      .eq('status', 'ready')
      .is('driver_id', null)
      .order('created_at', { ascending: false });

    if (profile.city_id) {
      query = query.eq('city_id', profile.city_id);
    }

    const { data: avail } = await query;
    if (avail) setAvailableOrders(avail);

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

  // تجميع الطلبات المتاحة حسب الحزمة (batch_id) حتى يستلم المندوب طلبات الزبون من كل المتاجر معاً
  const groupedAvailable = useMemo(() => {
    const groups = {};
    availableOrders.forEach((o) => {
      const key = o.batch_id || o.id;
      if (!groups[key]) {
        groups[key] = {
          groupKey: key,
          batchId: o.batch_id,
          orders: [],
          customerName: o.profiles?.full_name,
          zoneName: o.zones?.name,
          address: o.delivery_address,
          currency: o.cities?.currency || '',
          totalSubtotal: 0,
          totalDelivery: 0,
          grandTotal: 0,
        };
      }
      groups[key].orders.push(o);
      groups[key].totalSubtotal += Number(o.subtotal || 0);
      groups[key].totalDelivery += Number(o.delivery_fee || 0);
      groups[key].grandTotal += Number(o.total_amount || 0);
    });
    return Object.values(groups);
  }, [availableOrders]);

  // تجميع مهام المندوب الجارية حسب الحزمة (batch_id)
  const groupedActive = useMemo(() => {
    const active = myOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
    const groups = {};
    active.forEach((o) => {
      const key = o.batch_id || o.id;
      if (!groups[key]) {
        groups[key] = {
          groupKey: key,
          orders: [],
          customerId: o.customer_id,
          customerName: o.profiles?.full_name,
          customerPhone: o.customer_phone,
          zoneName: o.zones?.name,
          address: o.delivery_address,
          notes: o.notes,
          lat: o.lat,
          lng: o.lng,
          currency: o.cities?.currency || '',
          totalSubtotal: 0,
          grandTotal: 0,
        };
      }
      groups[key].orders.push(o);
      groups[key].totalSubtotal += Number(o.subtotal || 0);
      groups[key].grandTotal += Number(o.total_amount || 0);
    });
    return Object.values(groups);
  }, [myOrders]);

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

  const acceptGroup = async (group) => {
    if (groupedActive.length > 0) {
      return alert('لا يمكنك قبول طلب جديد قبل إتمام وتسليم طلبك الحالي!');
    }

    const ids = group.orders.map((o) => o.id);
    const { data: updatedRows, error } = await supabase
      .from('orders')
      .update({ driver_id: profile.id })
      .in('id', ids)
      .is('driver_id', null)
      .select();

    if (error || !updatedRows || updatedRows.length === 0) {
      loadDriverOrders();
      return alert('عذراً، تم استلام هذا الطلب للتو من قبل مندوب آخر.');
    }

    await supabase.from('notifications').insert({
      user_id: group.orders[0].customer_id,
      title: `تم تعيين مندوب لطلباتك!`,
      message: `المندوب ${profile.full_name} بدأ جولة استلام طلباتك من المتاجر.`,
      type: 'order',
      related_id: group.orders[0].id,
    });

    setActiveTab('my_orders');
    loadDriverOrders();
  };

  const toggleItemCheck = (itemId) => {
    setCheckedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const confirmStorePickup = async (order) => {
    await supabase
      .from('orders')
      .update({ status: 'picked_up', store_paid_by_driver: true })
      .eq('id', order.id);

    await supabase.from('notifications').insert({
      user_id: order.customer_id,
      title: `تم استلام طلبك #${order.order_number} من ${order.stores?.name}`,
      message: `المندوب حاسب المتجر واستلم الأصناف بنجاح.`,
      type: 'order',
      related_id: order.id,
    });

    loadDriverOrders();
  };

  const confirmAllDelivered = async (group) => {
    const ids = group.orders.map((o) => o.id);
    await supabase.from('orders').update({ status: 'delivered' }).in('id', ids);

    await supabase.from('notifications').insert({
      user_id: group.customerId,
      title: `تم توصيل جميع طلباتك بنجاح!`,
      message: 'شكراً لاستخدامك تطبيق طلباتك! نتمنى لك يوماً سعيداً.',
      type: 'order',
      related_id: ids[0],
    });

    loadDriverOrders();
  };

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
            طلبات متاحة ({groupedAvailable.length})
          </button>
          <button
            onClick={() => setActiveTab('my_orders')}
            className={`px-3 py-2 rounded-xl text-xs font-bold ${activeTab === 'my_orders' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            مهامي الحالية ({groupedActive.length})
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
          {groupedActive.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3.5 rounded-2xl text-xs font-extrabold text-center">
              تنبيه: لديك مهمة توصيل جارية حالياً. يجب الضغط على "تم تسليم الطلب" أولاً لتتمكن من قبول طلب جديد.
            </div>
          )}
          {groupedAvailable.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">لا توجد طلبات جاهزة للتوصيل حالياً</div>
          ) : (
            groupedAvailable.map((grp) => (
              <div key={grp.groupKey} className="bg-white p-4 rounded-2xl border shadow-sm space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-gray-900">زبون: {grp.customerName}</span>
                    {grp.orders.length > 1 && (
                      <span className="bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold flex items-center gap-1">
                        <Layers className="w-3 h-3" /> مجمّع من {grp.orders.length} متاجر
                      </span>
                    )}
                  </div>
                  <span className="bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full text-xs font-extrabold">
                    أجرة التوصيل: {grp.totalDelivery} {grp.currency}
                  </span>
                </div>

                <div className="text-xs text-gray-600 space-y-1">
                  <div><b>المصدر:</b> {grp.orders[0]?.order_type === 'custom' ? `توصيل خاص من: ${grp.orders[0]?.pickup_address}` : grp.orders.map((o) => o.stores?.name).join(' + ')}</div>
                  {grp.orders[0]?.order_type === 'custom' && <div className="text-amber-800 font-bold"><b>تفاصيل الغرض:</b> {grp.orders[0]?.notes}</div>}
                  <div><b>العنوان:</b> {grp.zoneName || ''} — {grp.address}</div>
                  <div><b>رأس المال المطلوب لمحاسبة المتاجر:</b> {grp.totalSubtotal} {grp.currency} | <b>تقبض من الزبون:</b> {grp.grandTotal} {grp.currency}</div>
                </div>

                <button
                  onClick={() => acceptGroup(grp)}
                  disabled={groupedActive.length > 0}
                  className={`w-full font-bold py-2.5 rounded-xl text-xs transition ${
                    groupedActive.length > 0
                      ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {groupedActive.length > 0 ? 'أكمل تسليم طلبك الحالي أولاً' : 'قبول مهمة التوصيل الآن'}
                </button>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'my_orders' ? (
        <div className="space-y-4">
          {groupedActive.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-xs text-gray-400 border">ليس لديك مهام توصيل جارية حالياً</div>
          ) : (
            groupedActive.map((grp) => {
              const allPickedUp = grp.orders.every((o) => o.status === 'picked_up');
              return (
                <div key={grp.groupKey} className="bg-white p-5 rounded-2xl border shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b pb-3">
                    <div>
                      <div className="font-extrabold text-base text-gray-900">الزبون: {grp.customerName}</div>
                      <div className="text-xs text-gray-500">عدد المتاجر في هذه الجولة: {grp.orders.length}</div>
                    </div>
                    <a
                      href={`tel:${grp.customerPhone}`}
                      className="bg-blue-50 text-blue-700 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1"
                    >
                      <Phone className="w-4 h-4" /> اتصال ({grp.customerPhone})
                    </a>
                  </div>

                  {/* قائمة التحقق لكل متجر على حدة حتى لا ينسى المندوب أي صنف */}
                  <div className="space-y-3">
                    <div className="text-xs font-extrabold text-gray-700">قائمة التجميع والمحاسبة (أشّر على كل صنف عند استلامه):</div>
                    {grp.orders.map((ord, index) => (
                      <div key={ord.id} className={`p-3.5 rounded-2xl border space-y-2.5 ${ord.status === 'picked_up' ? 'bg-emerald-50/40 border-emerald-200' : 'bg-amber-50/40 border-amber-200'}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-extrabold text-xs text-gray-900">
                            {index + 1}. {ord.order_type === 'custom' ? `توصيل خاص من: ${ord.pickup_address}` : `متجر: ${ord.stores?.name}`} (طلب #{ord.order_number})
                          </span>
                          <span className="text-xs font-extrabold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-lg">
                            ادفع للمتجر: {ord.subtotal} {grp.currency}
                          </span>
                        </div>

                        <div className="divide-y divide-gray-200/60 bg-white rounded-xl p-2 border border-gray-100">
                          {ord.order_items?.map((item) => {
                            const isChecked = !!checkedItems[item.id] || ord.status === 'picked_up';
                            return (
                              <div
                                key={item.id}
                                onClick={() => ord.status !== 'picked_up' && toggleItemCheck(item.id)}
                                className="py-1.5 px-1 flex items-center justify-between text-xs cursor-pointer"
                              >
                                <div className="flex items-center gap-2">
                                  {isChecked ? (
                                    <CheckSquare className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                                  ) : (
                                    <Square className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                  )}
                                  <span className={isChecked ? 'line-through text-gray-400' : 'font-bold text-gray-800'}>
                                    {item.quantity}x {item.product_name}
                                  </span>
                                </div>
                                <span className="text-[11px] text-gray-500">{item.unit_price * item.quantity}</span>
                              </div>
                            );
                          })}
                        </div>

                        {ord.status === 'ready' ? (
                          <button
                            onClick={() => confirmStorePickup(ord)}
                            className="w-full bg-amber-600 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1 hover:bg-amber-700"
                          >
                            <PackageCheck className="w-4 h-4" /> {ord.order_type === 'custom' ? 'تم استلام الغرض من نقطة الانطلاق' : `تم استلام أصناف ${ord.stores?.name} ومحاسبته نقداً`}
                          </button>
                        ) : (
                          <div className="text-center text-xs font-bold text-emerald-700 py-1">
                            ✔ تم الاستلام ومحاسبة المتجر بنجاح
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800">المبلغ الإجمالي المطلوب تحصيله من الزبون:</span>
                    <span className="text-base font-extrabold text-emerald-950">{grp.grandTotal} {grp.currency}</span>
                  </div>

                  <div className="text-xs text-gray-700 bg-gray-50 p-3 rounded-xl">
                    <b>عنوان التوصيل:</b> {grp.zoneName} - {grp.address}
                    {grp.notes && <div className="text-amber-700 mt-1"><b>ملاحظات:</b> {grp.notes}</div>}
                  </div>

                  {grp.lat && grp.lng && (
                    <MapPicker position={{ lat: grp.lat, lng: grp.lng }} readOnly={true} />
                  )}

                  {allPickedUp && (
                    <button
                      onClick={() => confirmAllDelivered(grp)}
                      className="w-full bg-emerald-600 text-white font-extrabold py-3.5 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-700 shadow-lg"
                    >
                      <CheckCircle className="w-4 h-4" /> تم تسليم جميع الطلبات وقبض {grp.grandTotal} {grp.currency} من الزبون
                    </button>
                  )}
                </div>
              );
            })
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
