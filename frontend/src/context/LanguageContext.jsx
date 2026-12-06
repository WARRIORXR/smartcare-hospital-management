/**
 * src/context/LanguageContext.jsx
 * -------------------------------
 * Shared interface labels in English (en), Hindi (hi) and Punjabi (pa).
 * The labels cover the navigation and the common actions; page bodies are
 * written in English.
 */

import React, { createContext, useContext, useState, useEffect } from 'react';

const TRANSLATIONS = {
  en: {
    brand: 'SmartCare',
    signIn: 'Sign in',
    signOut: 'Sign out',
    forgotPassword: 'Forgot password?',
    sandboxNotice:
      'This is a demo. Every record here is sample data, and the administrator account is not available on the shared demo.',
    navAnalytics: 'Analytics',
    navBloodStock: 'Blood stock',
    navBloodRequests: 'Blood requests',
    navDonors: 'Donors',
    navBookToken: 'Book a token',
    navMyPasses: 'My passes',
    patientPortal: 'Patient portal',
    medicalRecordsTitle: 'Medical records',
    billingTitle: 'Billing',
    noNotifications: 'No alerts right now.',
  },
  hi: {
    brand: 'स्मार्टकेयर',
    signIn: 'साइन इन करें',
    signOut: 'साइन आउट करें',
    forgotPassword: 'पासवर्ड भूल गए?',
    sandboxNotice:
      'यह एक डेमो है। यहाँ का सारा डेटा नमूना है, और साझा डेमो पर व्यवस्थापक (एडमिन) खाता उपलब्ध नहीं है।',
    navAnalytics: 'विश्लेषण',
    navBloodStock: 'रक्त भंडार',
    navBloodRequests: 'रक्त के अनुरोध',
    navDonors: 'रक्तदाता',
    navBookToken: 'टोकन बुक करें',
    navMyPasses: 'मेरे टोकन',
    patientPortal: 'मरीज़ पोर्टल',
    medicalRecordsTitle: 'मेडिकल रिकॉर्ड',
    billingTitle: 'बिलिंग',
    noNotifications: 'अभी कोई सूचना नहीं है।',
  },
  pa: {
    brand: 'ਸਮਾਰਟਕੇਅਰ',
    signIn: 'ਸਾਈਨ ਇਨ ਕਰੋ',
    signOut: 'ਸਾਈਨ ਆਊਟ ਕਰੋ',
    forgotPassword: 'ਪਾਸਵਰਡ ਭੁੱਲ ਗਏ?',
    sandboxNotice:
      'ਇਹ ਇੱਕ ਡੈਮੋ ਹੈ। ਇੱਥੇ ਦਾ ਸਾਰਾ ਡਾਟਾ ਨਮੂਨਾ ਹੈ, ਅਤੇ ਸਾਂਝੇ ਡੈਮੋ ’ਤੇ ਐਡਮਿਨ ਖਾਤਾ ਉਪਲਬਧ ਨਹੀਂ ਹੈ।',
    navAnalytics: 'ਵਿਸ਼ਲੇਸ਼ਣ',
    navBloodStock: 'ਖ਼ੂਨ ਦਾ ਭੰਡਾਰ',
    navBloodRequests: 'ਖ਼ੂਨ ਦੀਆਂ ਮੰਗਾਂ',
    navDonors: 'ਖ਼ੂਨਦਾਤਾ',
    navBookToken: 'ਟੋਕਨ ਬੁੱਕ ਕਰੋ',
    navMyPasses: 'ਮੇਰੇ ਟੋਕਨ',
    patientPortal: 'ਮਰੀਜ਼ ਪੋਰਟਲ',
    medicalRecordsTitle: 'ਮੈਡੀਕਲ ਰਿਕਾਰਡ',
    billingTitle: 'ਬਿਲਿੰਗ',
    noNotifications: 'ਇਸ ਵੇਲੇ ਕੋਈ ਸੂਚਨਾ ਨਹੀਂ ਹੈ।',
  },
};

const LanguageContext = createContext(null);

export const LanguageProvider = ({ children }) => {
  const [lang, setLang] = useState(() => localStorage.getItem('smartcare_lang') || 'en');

  // Tell browsers and screen readers which language the page is in.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const changeLanguage = (nextLang) => {
    if (TRANSLATIONS[nextLang]) {
      setLang(nextLang);
      localStorage.setItem('smartcare_lang', nextLang);
    }
  };

  const t = (key) => {
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang: changeLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'en',
      setLang: () => {},
      t: (k) => TRANSLATIONS.en[k] || k,
    };
  }
  return ctx;
};
