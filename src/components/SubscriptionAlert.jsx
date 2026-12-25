import React from 'react';
import { AlertTriangle, Phone, MessageCircle } from 'lucide-react';

export default function SubscriptionAlert({ expiresAt, monthlyFee = 0 }) {
  if (!expiresAt) return null;

  const diffMs = new Date(expiresAt).getTime() - Date.now();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft > 7) return null;

  const isFreeTrial = Number(monthlyFee) === 0;
  const subLabel = isFreeTrial ? 'اشتراكك المجاني (شهرين)' : 'اشتراكك الشهري';
  const waLink = 'https://wa.me' + '/963983641101';

  return (
    <div className={`border-2 rounded-2xl p-4 shadow-sm space-y-3 ${daysLeft <= 0 ? 'bg-red-50 border-red-300' : 'bg-amber-50 border-amber-300'}`}>
      <div className="flex items-start gap-2.5">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${daysLeft <= 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="font-extrabold text-xs sm:text-sm text-gray-900">
            {daysLeft <= 0
              ? `انتهت مدة ${subLabel} وتم إيقاف ظهور متجرك مؤقتاً!`
              : `تنبيه: ${subLabel} سينتهي خلال ${daysLeft === 7 ? 'أسبوع (7 أيام)' : `${daysLeft} أيام`}!`}
          </h3>
          <p className="text-xs text-gray-700 leading-relaxed">
            {daysLeft <= 0
              ? 'جميع أصنافك وبياناتك محفوظة بأمان. لتجديد الاشتراك المدفوع وإعادة تفعيل المتجر للزبائن، تواصل مع الإدارة عبر الرقم: '
              : 'هل ترغب بتجديد الاشتراك المدفوع لاستمرار عمل متجرك دون انقطاع؟ تواصل مع الإدارة عبر الرقم: '}
            <b dir="ltr">0983641101</b>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <a
          href="tel:0983641101"
          className="flex-1 bg-emerald-600 text-white py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-emerald-700 transition"
        >
          <Phone className="w-3.5 h-3.5" /> اتصال بالإدارة (0983641101)
        </a>
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 bg-green-600 text-white py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 hover:bg-green-700 transition"
        >
          <MessageCircle className="w-3.5 h-3.5" /> مراسلة واتساب
        </a>
      </div>
    </div>
  );
}
