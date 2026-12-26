import React, { useEffect, useState } from 'react';
import { Bell, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(587.33, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch (e) {}
}

export default function NotificationsBell({ userId }) {
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!userId) return;

    // ربط حساب المستخدم مع OneSignal لاستلام الإشعارات والهاتف مغلق
    if (window.OneSignalDeferred) {
      window.OneSignalDeferred.push(async function(OneSignal) {
        try {
          await OneSignal.login(String(userId));
          await OneSignal.Notifications.requestPermission();
        } catch (e) {}
      });
    }

    const fetchNotifications = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (data) setNotifications(data);
    };

    fetchNotifications();

    const channel = supabase
      .channel(`user-notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newNotif = payload.new;
          setNotifications((prev) => [newNotif, ...prev]);
          setToast(newNotif);
          playNotificationSound();
          setTimeout(() => setToast(null), 5000);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const deleteAllNotifications = async () => {
    await supabase.from('notifications').delete().eq('user_id', userId);
    setNotifications([]);
  };

  const deleteSingleNotification = async (id) => {
    await supabase.from('notifications').delete().eq('id', id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <div className="relative">
      {toast && (
        <div className="fixed top-4 left-4 right-4 md:left-auto md:right-4 md:w-96 bg-emerald-600 text-white p-4 rounded-xl shadow-2xl z-50 border border-emerald-400">
          <div className="font-bold text-sm">{toast.title}</div>
          <div className="text-xs mt-1 text-emerald-50">{toast.message}</div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-full bg-gray-100 hover:bg-gray-200 transition"
        title="الإشعارات"
      >
        <Bell className="w-5 h-5 text-gray-700" />
        {notifications.length > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">
            {notifications.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-gray-100 z-40 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b">
            <span className="font-bold text-sm text-gray-800">الإشعارات ({notifications.length})</span>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={deleteAllNotifications}
                className="text-xs text-red-600 font-bold flex items-center gap-1 hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" /> تحديد الكل كمقروء وحذفه
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400">لا توجد إشعارات جديدة</div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => deleteSingleNotification(n.id)}
                  className="p-3 text-right bg-emerald-50/40 hover:bg-red-50/50 transition cursor-pointer flex items-start justify-between gap-2"
                  title="اضغط لتحديد كمقروء وحذفه"
                >
                  <div>
                    <div className="font-bold text-xs text-gray-800">{n.title}</div>
                    <div className="text-xs text-gray-600 mt-1">{n.message}</div>
                    <div className="text-[10px] text-gray-400 mt-1">
                      {new Date(n.created_at).toLocaleTimeString('ar-SY', { hour: '2-digit', minute: '2-digit' })} • اضغط للحذف
                    </div>
                  </div>
                  <X className="w-3.5 h-3.5 text-gray-400 flex-shrink-0 mt-0.5" />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
