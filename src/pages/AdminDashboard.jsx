import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { MapPin, Users, ShieldCheck, BarChart3, Plus, Check, X, Trash2, Edit2 } from 'lucide-react';

export default function AdminDashboard({ profile }) {
  const isSuperAdmin = profile?.role === 'super_admin';
  const perms = isSuperAdmin
    ? { can_approve_users: true, can_manage_cities: true, can_manage_orders: true, can_view_finance: true }
    : profile?.permissions || {};

  const [activeTab, setActiveTab] = useState('cities');
  const [cities, setCities] = useState([]);
  const [zones, setZones] = useState([]);
  const [users, setUsers] = useState([]);
  const [stores, setStores] = useState([]);
  const [orders, setOrders] = useState([]);

  // حقول إضافة مدينة ومنطقة
  const [newCityName, setNewCityName] = useState('');
  const [newCityCurrency, setNewCityCurrency] = useState('ل.س');
  const [selectedCityId, setSelectedCityId] = useState('');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  // حقول تعيين مشرف
  const [modEmail, setModEmail] = useState('');
  const [modPerms, setModPerms] = useState({
    can_approve_users: true,
    can_manage_cities: false,
    can_manage_orders: true,
    can_view_finance: false,
  });

  const loadAllData = async () => {
    await supabase.rpc("auto_suspend_expired_stores");
    const [cRes, zRes, uRes, sRes, oRes] = await Promise.all([
      supabase.from('cities').select('*').order('created_at', { ascending: false }),
      supabase.from('zones').select('*, cities(name, currency)').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('stores').select('*, profiles(full_name, phone, email), cities(name)').order('created_at', { ascending: false }),
      supabase.from('orders').select('*, stores(name), profiles!orders_customer_id_fkey(full_name)').order('created_at', { ascending: false }).limit(50),
    ]);

    if (cRes.data) {
      setCities(cRes.data);
      if (cRes.data.length > 0 && !cRes.data.some((c) => c.id === selectedCityId)) {
        setSelectedCityId(cRes.data[0].id);
      } else if (cRes.data.length === 0) {
        setSelectedCityId('');
      }
    }
    if (zRes.data) setZones(zRes.data);
    if (uRes.data) setUsers(uRes.data);
    if (sRes.data) setStores(sRes.data);
    if (oRes.data) setOrders(oRes.data);
  };

  useEffect(() => {
    loadAllData();
  }, []);

  // 1. إدارة المدن والمناطق
  const handleAddCity = async (e) => {
    e.preventDefault();
    if (!newCityName.trim()) return;
    const { error } = await supabase.from('cities').insert({ name: newCityName.trim(), currency: newCityCurrency });
    if (error) return alert('خطأ: ' + error.message);
    setNewCityName('');
    loadAllData();
  };

  const editCity = async (city) => {
    const newName = prompt('أدخل الاسم الجديد للمدينة:', city.name);
    if (!newName || !newName.trim()) return;
    const newCurr = prompt('أدخل رمز العملة لهذه المدينة:', city.currency) || city.currency;
    const { error } = await supabase
      .from('cities')
      .update({ name: newName.trim(), currency: newCurr.trim() })
      .eq('id', city.id);
    if (error) return alert('خطأ في التعديل: ' + error.message);
    loadAllData();
  };

  const deleteCity = async (city) => {
    if (!confirm(`هل أنت متأكد من حذف مدينة "${city.name}"؟ سيتم حذف جميع المناطق التابعة لها تلقائياً.`)) return;
    const { error } = await supabase.from('cities').delete().eq('id', city.id);
    if (error) return alert('خطأ في الحذف: ' + error.message);
    loadAllData();
  };

  const handleAddZone = async (e) => {
    e.preventDefault();
    if (!selectedCityId || !newZoneName.trim()) return;
    const { error } = await supabase.from('zones').insert({
      city_id: selectedCityId,
      name: newZoneName.trim(),
      delivery_fee: Number(newZoneFee) || 0,
    });
    if (error) return alert('خطأ: ' + error.message);
    setNewZoneName('');
    setNewZoneFee('');
    loadAllData();
  };

  const updateZoneFee = async (zoneId, currentFee) => {
    const updated = prompt('أدخل أجرة التوصيل الجديدة لهذه المنطقة:', currentFee);
    if (updated === null || isNaN(Number(updated))) return;
    await supabase.from('zones').update({ delivery_fee: Number(updated) }).eq('id', zoneId);
    loadAllData();
  };

  const deleteZone = async (zoneId) => {
    if (!confirm('هل أنت متأكد من حذف هذه المنطقة؟')) return;
    await supabase.from('zones').delete().eq('id', zoneId);
    loadAllData();
  };

  // 2. الموافقة على الحسابات والمتاجر
  const deleteStorePermanently = async (store) => {
    if (!confirm(`تحذير: هل أنت متأكد من حذف متجر "${store.name}" وجميع أصنافه نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`)) return;
    const { error } = await supabase.from("stores").delete().eq("id", store.id);
    if (error) return alert("خطأ في حذف المتجر: " + error.message);
    alert("تم حذف المتجر نهائياً.");
    loadAllData();
  };

  const deleteUserPermanently = async (user) => {
    const roleLabel = user.role === "merchant" ? "التاجر" : "مندوب التوصيل";
    if (!confirm(`تحذير: هل أنت متأكد من حذف حساب ${roleLabel} "${user.full_name}" نهائياً من النظام؟`)) return;
    const { error } = await supabase.rpc("admin_delete_user_completely", { target_user_id: user.id });
    if (error) return alert("خطأ في الحذف: " + error.message);
    alert(`تم حذف حساب ${roleLabel} نهائياً.`);
    loadAllData();
  };

  const toggleUserApproval = async (user) => {
    const nextStatus = !user.is_approved;
    await supabase.from('profiles').update({ is_approved: nextStatus }).eq('id', user.id);
    if (nextStatus) {
      await supabase.from('notifications').insert({
        user_id: user.id,
        title: 'تم تفعيل حسابك في طلباتك!',
        message: 'وافقت الإدارة على طلب انضمامك، يمكنك الآن بدء العمل واستقبال الطلبات.',
        type: 'approval',
      });
    }
    loadAllData();
  };

  const toggleStoreApproval = async (store) => {
    const nextStatus = !store.is_approved;
    await supabase.from('stores').update({ is_approved: nextStatus }).eq('id', store.id);
    if (nextStatus) {
      await supabase.from('notifications').insert({
        user_id: store.owner_id,
        title: 'تم اعتماد متجرك!',
        message: `أصبح متجرك "${store.name}" ظاهراً الآن للزبائن في التطبيق.`,
        type: 'approval',
      });
    }
    loadAllData();
  };

  const updateStoreCommission = async (store) => {
    const rate = prompt(`نسبة عمولة التطبيق من متجر "${store.name}" (%):`, store.commission_rate);
    if (rate === null || isNaN(Number(rate))) return;
    await supabase.from('stores').update({ commission_rate: Number(rate) }).eq('id', store.id);
    loadAllData();
  };

  // 3. تعيين مشرفين (للمدير العام فقط)
  const handleAssignModerator = async (e) => {
    e.preventDefault();
    const target = users.find((u) => u.email.toLowerCase() === modEmail.trim().toLowerCase());
    if (!target) return alert('لم يتم العثور على مستخدم بهذا البريد الإلكتروني.');
    if (target.role === 'super_admin') return alert('لا يمكن تعديل حساب المدير العام.');

    await supabase.from('profiles').update({ role: 'moderator', permissions: modPerms }).eq('id', target.id);
    await supabase.from('notifications').insert({
      user_id: target.id,
      title: 'تم تعيينك مشرفاً في الإدارة',
      message: 'قام المدير العام بمنحك صلاحيات الإشراف على منصة طلباتك.',
      type: 'system',
    });
    setModEmail('');
    alert('تم تعيين المشرف وصلاحياته بنجاح!');
    loadAllData();
  };

  const removeModerator = async (userId) => {
    if (!confirm('هل تريد سحب صلاحيات الإشراف من هذا المستخدم؟')) return;
    await supabase.from('profiles').update({ role: 'customer', permissions: {} }).eq('id', userId);
    loadAllData();
  };

  const deliveredOrders = orders.filter((o) => o.status === 'delivered');
  const totalSales = deliveredOrders.reduce((acc, o) => acc + Number(o.subtotal || 0), 0);
  const totalCommissions = deliveredOrders.reduce((acc, o) => acc + Number(o.commission_amount || 0), 0);

  return (
    <div className="max-w-5xl mx-auto p-4 space-y-6">
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            {isSuperAdmin ? 'لوحة المدير العام (تحكم كامل)' : 'لوحة المشرف المساعد'}
          </h2>
          <p className="text-xs text-gray-500">إدارة المدن، الموافقات، المشرفين، وحركة الطلبات</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {perms.can_manage_cities && (
            <button
              onClick={() => setActiveTab('cities')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'cities' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              <MapPin className="w-4 h-4" /> المدن والمناطق
            </button>
          )}
          {perms.can_approve_users && (
            <button
              onClick={() => setActiveTab('approvals')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'approvals' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              <Users className="w-4 h-4" /> الموافقات والمتاجر
            </button>
          )}
          {isSuperAdmin && (
            <button
              onClick={() => setActiveTab('moderators')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'moderators' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              <ShieldCheck className="w-4 h-4" /> المشرفون
            </button>
          )}
          {(perms.can_manage_orders || perms.can_view_finance) && (
            <button
              onClick={() => setActiveTab('finance')}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${activeTab === 'finance' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              <BarChart3 className="w-4 h-4" /> الطلبات والمالية
            </button>
          )}
        </div>
      </div>

      {/* تبويب المدن والمناطق */}
      {activeTab === 'cities' && perms.can_manage_cities && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
            <h3 className="font-bold text-gray-800 text-sm">1. إضافة وإدارة المدن (بلا قيود)</h3>
            <form onSubmit={handleAddCity} className="flex gap-2">
              <input
                type="text"
                required
                placeholder="اسم المدينة (مثال: دمشق، درعا...)"
                value={newCityName}
                onChange={(e) => setNewCityName(e.target.value)}
                className="flex-1 px-3 py-2 border rounded-xl text-sm"
              />
              <input
                type="text"
                required
                placeholder="العملة (ل.س / $)"
                value={newCityCurrency}
                onChange={(e) => setNewCityCurrency(e.target.value)}
                className="w-24 px-3 py-2 border rounded-xl text-sm text-center"
              />
              <button type="submit" className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1">
                <Plus className="w-4 h-4" /> إضافة
              </button>
            </form>

            <div className="divide-y max-h-72 overflow-y-auto">
              {cities.length === 0 ? (
                <div className="py-4 text-center text-xs text-gray-400">لا توجد مدن مضافة بعد</div>
              ) : (
                cities.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="font-bold text-gray-800">
                      {c.name} <span className="text-xs text-gray-400">({c.currency})</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-lg">مفعّلة</span>
                      <button
                        onClick={() => editCity(c)}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        title="تعديل المدينة"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteCity(c)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                        title="حذف المدينة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
            <h3 className="font-bold text-gray-800 text-sm">2. إضافة منطقة / حي وأجرة التوصيل</h3>
            <form onSubmit={handleAddZone} className="space-y-3">
              <select
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="w-full px-3 py-2 border rounded-xl text-sm bg-white"
              >
                <option value="">اختر المدينة أولاً</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="اسم المنطقة أو الحي"
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  className="flex-1 px-3 py-2 border rounded-xl text-sm"
                />
                <input
                  type="number"
                  required
                  placeholder="أجرة التوصيل"
                  value={newZoneFee}
                  onChange={(e) => setNewZoneFee(e.target.value)}
                  className="w-32 px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <button type="submit" className="w-full bg-emerald-600 text-white py-2.5 rounded-xl text-xs font-bold">
                حفظ المنطقة وأجرة التوصيل
              </button>
            </form>

            <div className="divide-y max-h-72 overflow-y-auto">
              {zones.map((z) => (
                <div key={z.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-gray-800">{z.name}</span>
                    <span className="text-gray-400 mr-1">({z.cities?.name})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-700">{z.delivery_fee} {z.cities?.currency}</span>
                    <button onClick={() => updateZoneFee(z.id, z.delivery_fee)} className="p-1 text-blue-600 hover:bg-blue-50 rounded">
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => deleteZone(z.id)} className="p-1 text-red-600 hover:bg-red-50 rounded">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* تبويب الموافقات والمتاجر */}
      {activeTab === 'approvals' && perms.can_approve_users && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
            <h3 className="font-bold text-gray-800 text-sm">حسابات التجار ومناديب التوصيل</h3>
            <div className="divide-y">
              {users.filter((u) => u.role === 'merchant' || u.role === 'driver').map((u) => (
                <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-gray-900">
                      {u.full_name} <span className="text-xs bg-gray-100 px-2 py-0.5 rounded">{u.role === 'merchant' ? 'تاجر' : `مندوب (${u.vehicle_type || ''})`}</span>
                    </div>
                    <div className="text-xs text-gray-500">{u.phone} • {u.email}</div>
                  </div>
                  <button
                    onClick={() => toggleUserApproval(u)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${u.is_approved ? 'bg-red-50 text-red-600' : 'bg-emerald-600 text-white'}`}
                  >
                    {u.is_approved ? <><X className="w-3.5 h-3.5" /> إيقاف الحساب</> : <><Check className="w-3.5 h-3.5" /> موافقة وتفعيل</>}
                  </button>
                      <button
                        onClick={() => deleteUserPermanently(u)}
                        className="px-2.5 py-1.5 bg-red-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 hover:bg-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> حذف
                      </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
            <h3 className="font-bold text-gray-800 text-sm">المتاجر المسجلة ونسب العمولة</h3>
            <div className="divide-y">
              {stores.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-gray-900">{s.name} <span className="text-xs text-gray-400">({s.cities?.name || 'بدون مدينة'})</span></div>
                    <div className="text-xs text-gray-500">المالك: {s.profiles?.full_name} • العمولة: {s.commission_rate}%</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => updateStoreCommission(s)} className="px-2.5 py-1.5 bg-blue-50 text-blue-700 rounded-xl text-xs font-bold">
                      تعديل العمولة
                    </button>
                    <button
                      onClick={() => toggleStoreApproval(s)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold ${s.is_approved ? 'bg-red-50 text-red-600' : 'bg-emerald-600 text-white'}`}
                    >
                      {s.is_approved ? 'إخفاء المتجر' : 'اعتماد المتجر'}
                    </button>
                      <button
                        onClick={() => deleteStorePermanently(s)}
                        className="px-2.5 py-1.5 bg-red-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 hover:bg-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> حذف
                      </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* تبويب المشرفين (للمدير العام فقط) */}
      {activeTab === 'moderators' && isSuperAdmin && (
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-5">
          <h3 className="font-bold text-gray-800 text-sm">تعيين مشرف مساعد وتحديد صلاحياته</h3>
          <form onSubmit={handleAssignModerator} className="space-y-4">
            <input
              type="email"
              required
              placeholder="البريد الإلكتروني للمشرف (يجب أن يكون قد أنشأ حساباً في التطبيق)"
              value={modEmail}
              onChange={(e) => setModEmail(e.target.value)}
              className="w-full px-3 py-2.5 border rounded-xl text-sm"
            />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="flex items-center gap-2 p-2.5 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={modPerms.can_approve_users}
                  onChange={(e) => setModPerms({ ...modPerms, can_approve_users: e.target.checked })}
                />
                <span>قبول التجار والمناديب</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={modPerms.can_manage_cities}
                  onChange={(e) => setModPerms({ ...modPerms, can_manage_cities: e.target.checked })}
                />
                <span>إدارة المدن والمناطق</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={modPerms.can_manage_orders}
                  onChange={(e) => setModPerms({ ...modPerms, can_manage_orders: e.target.checked })}
                />
                <span>متابعة الطلبات</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 border rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={modPerms.can_view_finance}
                  onChange={(e) => setModPerms({ ...modPerms, can_view_finance: e.target.checked })}
                />
                <span>الاطلاع على التقارير المالية</span>
              </label>
            </div>
            <button type="submit" className="bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-xs font-bold">
              حفظ وتعيين كمشرف
            </button>
          </form>

          <div className="divide-y pt-4 border-t">
            <h4 className="font-bold text-xs text-gray-500 mb-2">المشرفون الحاليون:</h4>
            {users.filter((u) => u.role === 'moderator').map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-gray-800">{m.full_name}</span> ({m.email})
                </div>
                <button onClick={() => removeModerator(m.id)} className="text-red-600 hover:underline font-bold">
                  سحب الإشراف
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* تبويب الطلبات والمالية */}
      {activeTab === 'finance' && (
        <div className="space-y-4">
          {perms.can_view_finance && (
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-white p-4 rounded-2xl border text-center">
                <div className="text-xs text-gray-500">الطلبات المكتملة</div>
                <div className="text-xl font-extrabold text-gray-900 mt-1">{deliveredOrders.length}</div>
              </div>
              <div className="bg-white p-4 rounded-2xl border text-center">
                <div className="text-xs text-gray-500">إجمالي مبيعات المتاجر</div>
                <div className="text-xl font-extrabold text-emerald-600 mt-1">{totalSales.toLocaleString()}</div>
              </div>
              <div className="bg-white p-4 rounded-2xl border text-center">
                <div className="text-xs text-gray-500">أرباح وعمولات الإدارة</div>
                <div className="text-xl font-extrabold text-blue-600 mt-1">{totalCommissions.toLocaleString()}</div>
              </div>
            </div>
          )}

          <div className="bg-white p-5 rounded-2xl border space-y-3">
            <h3 className="font-bold text-sm text-gray-800">آخر الطلبات في المنصة</h3>
            <div className="divide-y">
              {orders.map((o) => (
                <div key={o.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">طلب #{o.order_number} - {o.stores?.name}</div>
                    <div className="text-gray-500">الزبون: {o.profiles?.full_name} • الإجمالي: {o.total_amount}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-gray-100 font-bold">{o.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
