import React, { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import AdminDashboard from './pages/AdminDashboard';
import MerchantDashboard from './pages/MerchantDashboard';
import DriverDashboard from './pages/DriverDashboard';
import CustomerApp from './pages/CustomerApp';
import NotificationsBell from './components/NotificationsBell';
import { ShoppingBag, LogOut, LayoutDashboard, Store, LogIn, X, Smartphone } from 'lucide-react';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adminViewAsCustomer, setAdminViewAsCustomer] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const ensureAndFetchProfile = async (user) => {
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (data) {
        setProfile(data);
      } else {
        const isSuper = user.email?.toLowerCase() === 'thaaeralhamdan855@gmail.com';
        const fallbackRole = isSuper ? 'super_admin' : (user.user_metadata?.role || 'customer');
        const newProfile = {
          id: user.id,
          email: user.email,
          full_name: user.user_metadata?.full_name || 'المدير العام',
          phone: user.user_metadata?.phone || '',
          role: fallbackRole,
          is_approved: isSuper || fallbackRole === 'customer',
        };
        const { data: inserted } = await supabase
          .from('profiles')
          .upsert(newProfile)
          .select()
          .maybeSingle();
        setProfile(inserted || newProfile);
      }
      setShowAuthModal(false);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) ensureAndFetchProfile(session.user);
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) ensureAndFetchProfile(session.user);
      else {
        setProfile(null);
        setLoading(false);
      }
    });

    useEffect(() => {
    if (profile?.id && window.OneSignalDeferred) {
      window.OneSignalDeferred.push(async function(OneSignal) {
        try {
          await OneSignal.login(String(profile.id));
          await OneSignal.Notifications.requestPermission();
        } catch (e) {}
      });
    }
  }, [profile?.id]);

  return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center space-y-2">
          <div className="w-9 h-9 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-xs font-bold text-gray-500">جاري تحميل طلباتك...</p>
        </div>
      </div>
    );
  }

  const isAdminOrMod = profile?.role === 'super_admin' || profile?.role === 'moderator';

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-100 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-3 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald-600 text-white rounded-xl flex items-center justify-center shadow-sm">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold text-sm text-gray-900">طلباتك</span>
              {profile && (
                <span className="text-[10px] text-gray-400 mr-2 hidden sm:inline">({profile.full_name})</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!session || !profile ? (
              <div className="flex items-center gap-1.5">
                <a
                  href="https://github.com/thaaerhamdan/talabatak-app/releases/download/v1.0.0/default.apk"
                  className="text-[11px] font-bold px-2.5 py-2 rounded-xl bg-gray-900 text-white flex items-center gap-1 hover:bg-gray-800 transition shadow-sm"
                  title="تحميل تطبيق الأندرويد APK"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  <span>تطبيق APK</span>
                </a>
                <button
                  onClick={() => setShowAuthModal(true)}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-emerald-600 text-white flex items-center gap-1 hover:bg-emerald-700 transition shadow-sm"
                >
                  <LogIn className="w-3.5 h-3.5" /> دخول
                </button>
              </div>
            ) : (
              <>
                {isAdminOrMod && (
                  <button
                    onClick={() => setAdminViewAsCustomer(!adminViewAsCustomer)}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 flex items-center gap-1 hover:bg-emerald-100 transition"
                  >
                    {adminViewAsCustomer ? (
                      <><LayoutDashboard className="w-3.5 h-3.5" /> لوحة الإدارة</>
                    ) : (
                      <><Store className="w-3.5 h-3.5" /> تصفح كزبون</>
                    )}
                  </button>
                )}

                <NotificationsBell userId={profile.id} />

                <button
                  onClick={() => supabase.auth.signOut()}
                  className="p-2 rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600 transition"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="py-1">
        {!session || !profile ? (
          <CustomerApp profile={null} onRequireAuth={() => setShowAuthModal(true)} />
        ) : isAdminOrMod ? (
          adminViewAsCustomer ? (
            <CustomerApp profile={profile} onRequireAuth={() => setShowAuthModal(true)} />
          ) : (
            <AdminDashboard profile={profile} />
          )
        ) : profile.role === 'merchant' ? (
          <MerchantDashboard profile={profile} />
        ) : profile.role === 'driver' ? (
          <DriverDashboard profile={profile} />
        ) : (
          <CustomerApp profile={profile} onRequireAuth={() => setShowAuthModal(true)} />
        )}
      </main>

      {/* نافذة تسجيل الدخول المنبثقة عند الحاجة فقط */}
      {showAuthModal && (!session || !profile) && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 overflow-y-auto">
          <div className="relative w-full max-w-md">
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-3 left-3 z-10 bg-gray-100 hover:bg-gray-200 text-gray-700 p-2 rounded-full"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
            <AuthPage />
          </div>
        </div>
      )}
    </div>
  );
}
