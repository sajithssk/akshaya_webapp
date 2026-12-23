// Starting content. Once an admin saves, the live site uses the database and this is only the fallback.
const SITE = {
  centre: {
    name: { en: "Akshaya Centre Kottarakara", ml: "അക്ഷയ കേന്ദ്രം കൊട്ടാരക്കര" },
    address: {
      en: "Akshaya Centre Kottarakara, Saj Tower, Venus Junction, NH 744, Kottarakara, Kollam, Kerala",
      ml: "അക്ഷയ കേന്ദ്രം കൊട്ടാരക്കര, സാജ് ടവർ, വീനസ് ജംഗ്ഷൻ, NH 744, കൊട്ടാരക്കര, കൊല്ലം, കേരളം"
    },
    phones: ["+91 94467 97646", "+91 94479 94327"],
    whatsapp: "+91 94479 94327",
    email: "akshayakl85@gmail.com",
    lat: 9.0054568,
    lng: 76.7772778,
    schedule: { open: "09:30", close: "17:30", days: [1, 2, 3, 4, 5, 6] }
  },

  // Kerala Gazette, G.O. (P) No. 22/2026/GAD. Id-ul-Fitr, Bakrid and Muharram may move with the moon.
  specialDays: [
    { date: "2026-12-25", reason: { en: "Christmas", ml: "ക്രിസ്മസ്" } },
    { date: "2027-01-02", reason: { en: "Mannam Jayanthi", ml: "മന്നം ജയന്തി" } },
    { date: "2027-01-26", reason: { en: "Republic Day", ml: "റിപ്പബ്ലിക് ദിനം" } },
    { date: "2027-03-06", reason: { en: "Maha Sivarathri", ml: "മഹാശിവരാത്രി" } },
    { date: "2027-03-10", reason: { en: "Id-ul-Fitr (Ramzan)", ml: "ഈദുൽ ഫിത്ർ (റംസാൻ)" } },
    { date: "2027-03-25", reason: { en: "Maundy Thursday", ml: "പെസഹാ വ്യാഴം" } },
    { date: "2027-03-26", reason: { en: "Good Friday", ml: "ദുഃഖവെള്ളി" } },
    { date: "2027-03-28", reason: { en: "Easter", ml: "ഈസ്റ്റർ" } },
    { date: "2027-04-14", reason: { en: "Dr. B.R. Ambedkar Jayanthi", ml: "ഡോ. ബി.ആർ. അംബേദ്കർ ജയന്തി" } },
    { date: "2027-04-15", reason: { en: "Vishu", ml: "വിഷു" } },
    { date: "2027-05-01", reason: { en: "May Day", ml: "മെയ് ദിനം" } },
    { date: "2027-05-17", reason: { en: "Id-ul-Ad'ha (Bakrid)", ml: "ഈദുൽ അദ്ഹ (ബക്രീദ്)" } },
    { date: "2027-06-15", reason: { en: "Muharram", ml: "മുഹറം" } },
    { date: "2027-08-02", reason: { en: "Karkadaka Vavu", ml: "കർക്കടക വാവ്" } },
    { date: "2027-08-14", reason: { en: "Milad-i-Sherif", ml: "നബിദിനം" } },
    { date: "2027-08-15", reason: { en: "Independence Day", ml: "സ്വാതന്ത്ര്യദിനം" } },
    { date: "2027-08-24", reason: { en: "Sreekrishna Jayanthi", ml: "ശ്രീകൃഷ്ണ ജയന്തി" } },
    { date: "2027-08-28", reason: { en: "Ayyankali Jayanthi", ml: "അയ്യങ്കാളി ജയന്തി" } },
    { date: "2027-09-11", reason: { en: "First Onam", ml: "ഒന്നാം ഓണം" } },
    { date: "2027-09-12", reason: { en: "Thiruvonam", ml: "തിരുവോണം" } },
    { date: "2027-09-13", reason: { en: "Third Onam", ml: "മൂന്നാം ഓണം" } },
    { date: "2027-09-14", reason: { en: "Fourth Onam", ml: "നാലാം ഓണം" } },
    { date: "2027-09-15", reason: { en: "Sree Narayana Guru Jayanthi", ml: "ശ്രീനാരായണ ഗുരു ജയന്തി" } },
    { date: "2027-09-22", reason: { en: "Sree Narayana Guru Samadhi", ml: "ശ്രീനാരായണ ഗുരു സമാധി" } },
    { date: "2027-10-02", reason: { en: "Gandhi Jayanthi", ml: "ഗാന്ധി ജയന്തി" } },
    { date: "2027-10-09", reason: { en: "Mahanavami", ml: "മഹാനവമി" } },
    { date: "2027-10-10", reason: { en: "Vijayadasami", ml: "വിജയദശമി" } },
    { date: "2027-10-28", reason: { en: "Deepavali", ml: "ദീപാവലി" } },
    { date: "2027-12-25", reason: { en: "Christmas", ml: "ക്രിസ്മസ്" } }
  ],

  notices: [],

  services: [
    {
      id: "certificates",
      title: { en: "Certificates", ml: "സർട്ടിഫിക്കറ്റുകൾ" },
      items: [
        {
          name: { en: "Income certificate", ml: "വരുമാന സർട്ടിഫിക്കറ്റ്" },
          docs: [
            { en: "Affidavit", ml: "സത്യവാങ്മൂലം" },
            { en: "Ration card", ml: "റേഷൻ കാർഡ്" },
            { en: "Proof of income, for example salary certificate, Form 16, IT return, land tax receipt or local body tax receipt", ml: "വരുമാന തെളിവ്, ഉദാ: ശമ്പള സർട്ടിഫിക്കറ്റ്, ഫോം 16, ഐടി റിട്ടേൺ, ഭൂനികുതി രസീത് അല്ലെങ്കിൽ തദ്ദേശ സ്ഥാപന നികുതി രസീത്" }
          ],
          validity: { en: "1 year", ml: "1 വർഷം" },
          time: { en: "Up to 6 working days", ml: "പരമാവധി 6 പ്രവൃത്തി ദിവസം" }
        },
        {
          name: { en: "Caste certificate", ml: "ജാതി സർട്ടിഫിക്കറ്റ്" },
          docs: [
            { en: "Affidavit", ml: "സത്യവാങ്മൂലം" },
            { en: "Ration card", ml: "റേഷൻ കാർഡ്" },
            { en: "School certificate", ml: "സ്കൂൾ സർട്ടിഫിക്കറ്റ്" },
            { en: "Any document that shows your caste", ml: "ജാതി തെളിയിക്കുന്ന ഏതെങ്കിലും രേഖ" }
          ],
          validity: { en: "3 years", ml: "3 വർഷം" },
          time: { en: "Up to 3 working days", ml: "പരമാവധി 3 പ്രവൃത്തി ദിവസം" }
        },
        {
          name: { en: "Domicile certificate", ml: "ഡൊമിസൈൽ സർട്ടിഫിക്കറ്റ്" },
          docs: [
            { en: "Aadhaar card", ml: "ആധാർ കാർഡ്" },
            { en: "Affidavit", ml: "സത്യവാങ്മൂലം" },
            { en: "Birth certificate", ml: "ജനന സർട്ടിഫിക്കറ്റ്" },
            { en: "Election ID card", ml: "തിരഞ്ഞെടുപ്പ് തിരിച്ചറിയൽ കാർഡ്" },
            { en: "ID proof", ml: "തിരിച്ചറിയൽ രേഖ" },
            { en: "Ration card", ml: "റേഷൻ കാർഡ്" },
            { en: "School certificate of parents", ml: "മാതാപിതാക്കളുടെ സ്കൂൾ സർട്ടിഫിക്കറ്റ്" }
          ],
          validity: { en: "Lifelong", ml: "ആജീവനാന്തം" },
          time: { en: "Up to 3 working days", ml: "പരമാവധി 3 പ്രവൃത്തി ദിവസം" }
        },
        {
          name: { en: "Nativity certificate", ml: "നേറ്റിവിറ്റി സർട്ടിഫിക്കറ്റ്" },
          docs: [
            { en: "Affidavit", ml: "സത്യവാങ്മൂലം" },
            { en: "Birth certificate", ml: "ജനന സർട്ടിഫിക്കറ്റ്" },
            { en: "Ration card", ml: "റേഷൻ കാർഡ്" },
            { en: "School certificate", ml: "സ്കൂൾ സർട്ടിഫിക്കറ്റ്" },
            { en: "School certificate of parents", ml: "മാതാപിതാക്കളുടെ സ്കൂൾ സർട്ടിഫിക്കറ്റ്" }
          ],
          validity: { en: "Lifelong", ml: "ആജീവനാന്തം" },
          time: { en: "Up to 5 working days", ml: "പരമാവധി 5 പ്രവൃത്തി ദിവസം" }
        },
        {
          name: { en: "Birth and death certificates", ml: "ജനന, മരണ സർട്ടിഫിക്കറ്റുകൾ" },
          fee: { en: "Akshaya service charge of ₹40 for each, plus the government application fee", ml: "ഓരോന്നിനും അക്ഷയ സർവീസ് ചാർജ് ₹40, കൂടാതെ സർക്കാർ അപേക്ഷാ ഫീസും" }
        }
      ]
    },
    {
      id: "aadhaar",
      title: { en: "Aadhaar", ml: "ആധാർ" },
      items: [
        {
          name: { en: "New Aadhaar enrolment", ml: "പുതിയ ആധാർ എൻറോൾമെന്റ്" },
          docs: [
            { en: "Proof of identity showing your name and photo", ml: "പേരും ഫോട്ടോയും ഉള്ള തിരിച്ചറിയൽ രേഖ" },
            { en: "Proof of address in India", ml: "ഇന്ത്യയിലെ വിലാസം തെളിയിക്കുന്ന രേഖ" },
            { en: "Proof of date of birth, if you have one. A child born on or after 1 October 2023 needs the birth certificate", ml: "ജനനത്തീയതി തെളിയിക്കുന്ന രേഖ, ഉണ്ടെങ്കിൽ. 2023 ഒക്ടോബർ 1 നോ ശേഷമോ ജനിച്ച കുട്ടിക്ക് ജനന സർട്ടിഫിക്കറ്റ് വേണം" }
          ],
          fee: { en: "Free", ml: "സൗജന്യം" }
        },
        {
          name: { en: "Aadhaar update (name, address, mobile, biometrics)", ml: "ആധാർ തിരുത്തൽ (പേര്, വിലാസം, മൊബൈൽ, ബയോമെട്രിക്)" },
          docs: [
            { en: "Name, address or date of birth changes need a supporting document from the UIDAI list", ml: "പേര്, വിലാസം, ജനനത്തീയതി മാറ്റാൻ UIDAI പട്ടികയിലെ ഒരു രേഖ വേണം" }
          ],
          fee: { en: "Name, address, date of birth or gender: ₹75. Fingerprints, iris or photo: ₹125. Free for a child's mandatory biometric update, and when a detail change is done together with a biometric update.", ml: "പേര്, വിലാസം, ജനനത്തീയതി, ലിംഗം: ₹75. വിരലടയാളം, കൃഷ്ണമണി, ഫോട്ടോ: ₹125. കുട്ടിയുടെ നിർബന്ധിത ബയോമെട്രിക് പുതുക്കലിനും, ബയോമെട്രിക് പുതുക്കലിനൊപ്പം വിവരം മാറ്റുമ്പോഴും സൗജന്യം." }
        }
      ]
    },
    {
      id: "bills",
      title: { en: "Bills and payments", ml: "ബില്ലുകളും പേയ്മെന്റുകളും" },
      items: [
        {
          name: { en: "Electricity bill (KSEB)", ml: "വൈദ്യുതി ബിൽ (KSEB)" },
          docs: [{ en: "Consumer number from your latest bill", ml: "ഏറ്റവും പുതിയ ബില്ലിലെ കൺസ്യൂമർ നമ്പർ" }]
        },
        {
          name: { en: "Water bill", ml: "വാട്ടർ ബിൽ" },
          docs: [{ en: "Consumer number from your latest bill", ml: "ഏറ്റവും പുതിയ ബില്ലിലെ കൺസ്യൂമർ നമ്പർ" }]
        },
        { name: { en: "Other online bill payments", ml: "മറ്റ് ഓൺലൈൻ ബിൽ പേയ്മെന്റുകൾ" } }
      ]
    },
    {
      id: "civil",
      title: { en: "Ration card and civil supplies", ml: "റേഷൻ കാർഡും സിവിൽ സപ്ലൈസും" },
      items: [
        { name: { en: "Ration card services", ml: "റേഷൻ കാർഡ് സേവനങ്ങൾ" } },
        { name: { en: "Grievance filing", ml: "പരാതി സമർപ്പണം" } }
      ]
    },
    {
      id: "education",
      title: { en: "Education and exams", ml: "വിദ്യാഭ്യാസവും പരീക്ഷകളും" },
      items: [
        { name: { en: "Online exam and admission applications", ml: "ഓൺലൈൻ പരീക്ഷ, പ്രവേശന അപേക്ഷകൾ" } },
        { name: { en: "Computer training", ml: "കമ്പ്യൂട്ടർ പരിശീലനം" } }
      ]
    },
    {
      id: "insurance",
      title: { en: "Insurance", ml: "ഇൻഷുറൻസ്" },
      items: [
        { name: { en: "General insurance", ml: "ജനറൽ ഇൻഷുറൻസ്" } }
      ]
    }
  ],

  products: [
    { name: { en: "Printing and photocopy", ml: "പ്രിന്റിംഗ്, ഫോട്ടോകോപ്പി" } },
    { name: { en: "Scanning", ml: "സ്കാനിംഗ്" } },
    { name: { en: "Passport-size photos", ml: "പാസ്പോർട്ട് സൈസ് ഫോട്ടോ" } },
    { name: { en: "Lamination", ml: "ലാമിനേഷൻ" } },
    { name: { en: "Stationery", ml: "സ്റ്റേഷനറി" } }
  ]
};

export default SITE;
