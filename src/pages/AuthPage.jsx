import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { ShoppingBag, Store, Bike, User, Lock, Phone, MapPin } from 'lucide-react';

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [role, setRole] = useState('customer');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [cityId, setCityId] = useState('');
  const [vehicleType, setVehicleType] = useState('دراجة نارية');
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    supabase.from('cities').select('*').eq('is_active', true).then(({ data }) => {
      if (data) setCities(data);
    });
  }, []);

  const formatAuthEmail = (input) => {
    const clean = input.trim().toLowerCase();
    if (clean.includes('@')) return clean;
    const digitsOnly = clean.replace(/\s+/g, '');
    return `${digitsOnly}@talabatak.local`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    const authEmail = formatAuthEmail(identifier);
    const phoneValue = identifier.includes('@') ? '' : identifier.trim();

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (error) throw new Error('رقم الهاتف أو كلمة المرور غير صحيحة');
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password,
          options: {
            data: {
              full_name: fullName,
              phone: phoneValue,
              role,
            },
          },
        });
        if (error) throw error;

        if (data?.user) {
          await supabase
            .from('profiles')
            .update({
              phone: phoneValue,
              city_id: cityId || null,
              vehicle_type: role === 'driver' ? vehicleType : null,
            })
            .eq('id', data.user.id);

          if (role === 'merchant' || role === 'driver') {
            const { data: admins } = await supabase
              .from('profiles')
              .select('id')
              .in('role', ['super_admin', 'moderator']);

            if (admins && admins.length > 0) {
              const roleLabel = role === 'merchant' ? 'تاجر جديد' : 'مندوب توصيل جديد';
              const notifs = admins.map((admin) => ({
                user_id: admin.id,
                title: `طلب انضمام: ${roleLabel}`,
                message: `سجّل ${fullName} برقم (${phoneValue}) وينتظر موافقتك لتفعيل الحساب.`,
                type: 'approval',
                related_id: data.user.id,
              }));
              await supabase.from('notifications').insert(notifs);
            }
            setMessage({
              type: 'success',
              text: 'تم إنشاء حسابك بنجاح! حسابك الآن بانتظار موافقة الإدارة لتفعيله.',
            });
          } else {
            setMessage({
              type: 'success',
              text: 'تم إنشاء الحساب بنجاح! جاري تحويلك...',
            });
          }
        }
      }
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'حدث خطأ أثناء العملية' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-600 to-teal-800 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-gray-900">طلباتك - Talabatak</h1>
          <p className="text-xs text-gray-500">سجّل برقم هاتفك مباشرة وابدأ العمل أو الطلب</p>
        </div>

        <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => { setIsLogin(true); setMessage(null); }}
            className={`py-2 text-sm font-bold rounded-lg transition ${isLogin ? 'bg-white text-emerald-600 shadow' : 'text-gray-600'}`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => { setIsLogin(false); setMessage(null); }}
            className={`py-2 text-sm font-bold rounded-lg transition ${!isLogin ? 'bg-white text-emerald-600 shadow' : 'text-gray-600'}`}
          >
            حساب جديد
          </button>
        </div>

        {!isLogin && (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-gray-700">نوع الحساب:</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setRole('customer')}
                className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition ${role === 'customer' ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-bold' : 'border-gray-200 text-gray-600'}`}
              >
                <User className="w-5 h-5" />
                <span className="text-xs">زبون</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('merchant')}
                className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition ${role === 'merchant' ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-bold' : 'border-gray-200 text-gray-600'}`}
              >
                <Store className="w-5 h-5" />
                <span className="text-xs">تاجر / متجر</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('driver')}
                className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition ${role === 'driver' ? 'border-emerald-600 bg-emerald-50 text-emerald-700 font-bold' : 'border-gray-200 text-gray-600'}`}
              >
                <Bike className="w-5 h-5" />
                <span className="text-xs">مندوب توصيل</span>
              </button>
            </div>
          </div>
        )}

        {message && (
          <div className={`p-3 rounded-xl text-xs font-bold ${message.type === 'error' ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute right-3 top-3.5" />
                <input
                  type="text"
                  required
                  placeholder="الاسم الكامل أو اسم المتجر"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pr-10 pl-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>

              {cities.length > 0 && (
                <div className="relative">
                  <MapPin className="w-4 h-4 text-gray-400 absolute right-3 top-3.5" />
                  <select
                    required={role === 'merchant' || role === 'driver'}
                    value={cityId}
                    onChange={(e) => setCityId(e.target.value)}
                    className="w-full pr-10 pl-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:border-emerald-600"
                  >
                    <option value="">اختر المدينة</option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {role === 'driver' && (
                <div>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:border-emerald-600"
                  >
                    <option value="دراجة نارية">دراجة نارية</option>
                    <option value="سيارة">سيارة</option>
                    <option value="دراجة هوائية / كهربائية">دراجة هوائية / كهربائية</option>
                  </select>
                </div>
              )}
            </>
          )}

          <div className="relative">
            <Phone className="w-4 h-4 text-gray-400 absolute right-3 top-3.5" />
            <input
              type="text"
              required
              placeholder={isLogin ? 'رقم الهاتف (أو البريد للإدارة)' : 'رقم الهاتف (مثال: 09xxxxxxxx)'}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full pr-10 pl-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-gray-400 absolute right-3 top-3.5" />
            <input
              type="password"
              required
              minLength={6}
              placeholder="كلمة المرور (6 أحرف أو أرقام على الأقل)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pr-10 pl-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 transition shadow-lg shadow-emerald-600/20 disabled:opacity-50"
          >
            {loading ? 'جاري المعالجة...' : isLogin ? 'دخول إلى التطبيق' : 'إنشاء الحساب'}
          </button>
        </form>
      </div>
    </div>
  );
}
