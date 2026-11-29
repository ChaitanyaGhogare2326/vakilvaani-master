// Documents to bring, likely next steps and the type of fee, per matter type. No prices are ever invented.
import type { MatterType } from './extract'
import type { Lang } from './text'

type L3 = Record<Lang, string>

export interface Checklist {
  documents: Array<{ id: string; label: L3 }>
  steps: L3[]
  fee: L3
}

const ID_PROOF = { id: 'id', label: { en: 'Aadhaar card or other photo ID', hi: 'आधार कार्ड या कोई फोटो पहचान पत्र', mr: 'आधार कार्ड किंवा इतर फोटो ओळखपत्र' } }
const NOTICE = { id: 'notice', label: { en: 'Any notice or letter you received', hi: 'आपको मिला कोई भी नोटिस या पत्र', mr: 'तुम्हाला आलेली कोणतीही नोटीस किंवा पत्र' } }

const DOCS: Record<MatterType, Checklist['documents']> = {
  land: [
    { id: '712', label: { en: '7/12 extract (Satbara) of the land', hi: 'ज़मीन का 7/12 उतारा (सातबारा)', mr: 'जमिनीचा ७/१२ उतारा (सातबारा)' } },
    { id: '8a', label: { en: '8-A extract and land map (if any)', hi: '8-अ उतारा और ज़मीन का नक्शा (अगर हो)', mr: '८-अ उतारा आणि जमिनीचा नकाशा (असल्यास)' } },
    { id: 'mutation', label: { en: 'Mutation entry (Ferfar) copies', hi: 'फेरफार (म्यूटेशन) की प्रतियाँ', mr: 'फेरफार नोंदींच्या प्रती' } },
    NOTICE,
    ID_PROOF,
  ],
  property: [
    { id: 'deed', label: { en: 'Sale deed or ownership papers', hi: 'बिक्री पत्र या मालिकाना कागज़', mr: 'खरेदीखत किंवा मालकीचे कागद' } },
    { id: 'tax', label: { en: 'Property tax receipts', hi: 'संपत्ति कर की रसीदें', mr: 'मालमत्ता कराच्या पावत्या' } },
    NOTICE,
    ID_PROOF,
  ],
  rent: [
    { id: 'agreement', label: { en: 'Rent agreement', hi: 'किराया अनुबंध', mr: 'भाडे करार' } },
    { id: 'receipts', label: { en: 'Rent and deposit payment receipts or bank entries', hi: 'किराया और जमा राशि की रसीदें या बैंक एंट्री', mr: 'भाडे आणि डिपॉझिटच्या पावत्या किंवा बँक नोंदी' } },
    { id: 'chats', label: { en: 'Messages with the owner or tenant', hi: 'मालिक या किरायेदार से हुए संदेश', mr: 'घरमालक किंवा भाडेकरूसोबतचे संदेश' } },
    ID_PROOF,
  ],
  money_recovery: [
    NOTICE,
    { id: 'loan', label: { en: 'Loan papers or any written promise', hi: 'कर्ज़ के कागज़ या कोई लिखित वादा', mr: 'कर्जाचे कागद किंवा कोणतेही लेखी वचन' } },
    { id: 'bank', label: { en: 'Bank statements showing payments', hi: 'भुगतान दिखाने वाले बैंक स्टेटमेंट', mr: 'भरणा दाखवणारी बँक स्टेटमेंट्स' } },
    ID_PROOF,
  ],
  family: [
    { id: 'marriage', label: { en: 'Marriage certificate or wedding photos/card', hi: 'विवाह प्रमाण पत्र या शादी की फोटो/कार्ड', mr: 'विवाह प्रमाणपत्र किंवा लग्नाचे फोटो/पत्रिका' } },
    { id: 'income', label: { en: 'Proof of income of both sides (if known)', hi: 'दोनों पक्षों की आय का प्रमाण (अगर पता हो)', mr: 'दोन्ही बाजूंच्या उत्पन्नाचा पुरावा (माहीत असल्यास)' } },
    { id: 'children', label: { en: "Children's birth certificates (if any)", hi: 'बच्चों के जन्म प्रमाण पत्र (अगर हों)', mr: 'मुलांचे जन्म दाखले (असल्यास)' } },
    ID_PROOF,
  ],
  consumer: [
    { id: 'bill', label: { en: 'Bill or invoice', hi: 'बिल या चालान', mr: 'बिल किंवा पावती' } },
    { id: 'warranty', label: { en: 'Warranty card and complaint emails or messages', hi: 'वारंटी कार्ड और शिकायत के ईमेल या संदेश', mr: 'वॉरंटी कार्ड आणि तक्रारीचे ईमेल किंवा संदेश' } },
    ID_PROOF,
  ],
  other: [NOTICE, ID_PROOF],
}

const STEPS: L3[] = [
  { en: 'Your advocate reads your papers and explains your options.', hi: 'आपके वकील आपके कागज़ पढ़कर आपके विकल्प समझाएंगे।', mr: 'तुमचे वकील तुमचे कागद वाचून तुमचे पर्याय समजावतील.' },
  { en: 'If there is a notice, a reply is usually sent before the deadline.', hi: 'अगर नोटिस है, तो आमतौर पर आख़िरी तारीख से पहले जवाब भेजा जाता है।', mr: 'नोटीस असल्यास, साधारणपणे शेवटच्या तारखेच्या आधी उत्तर पाठवले जाते.' },
  { en: 'Talks or mediation may settle it. If not, a case may be filed.', hi: 'बातचीत या मध्यस्थता से सुलझ सकता है। नहीं तो केस दायर हो सकता है।', mr: 'चर्चा किंवा मध्यस्थीने तोडगा निघू शकतो. नाहीतर दावा दाखल होऊ शकतो.' },
]

const FEE: L3 = {
  en: 'Fees are usually per consultation, per hearing, or a fixed amount for the whole matter. Ask your advocate before starting.',
  hi: 'फीस आमतौर पर हर सलाह, हर सुनवाई, या पूरे मामले के लिए तय रकम होती है। शुरू करने से पहले वकील से पूछें।',
  mr: 'फी साधारणपणे प्रत्येक सल्ल्यासाठी, प्रत्येक सुनावणीसाठी, किंवा संपूर्ण प्रकरणासाठी ठरलेली रक्कम असते. सुरू करण्याआधी वकिलांना विचारा.',
}

export function checklistFor(type: MatterType): Checklist {
  return { documents: DOCS[type], steps: STEPS, fee: FEE }
}

export const LEGAL_AID: L3 = {
  en: 'Free legal aid: your District Legal Services Authority (DLSA) can help if you cannot afford a lawyer. National legal aid helpline: 15100 (toll-free).',
  hi: 'मुफ़्त कानूनी सहायता: अगर आप वकील का खर्च नहीं उठा सकते, तो ज़िला विधिक सेवा प्राधिकरण (DLSA) मदद कर सकता है। राष्ट्रीय कानूनी सहायता हेल्पलाइन: 15100 (टोल-फ्री)।',
  mr: 'मोफत कायदेशीर मदत: वकिलाचा खर्च परवडत नसल्यास जिल्हा विधी सेवा प्राधिकरण (DLSA) मदत करू शकते. राष्ट्रीय कायदेशीर मदत हेल्पलाइन: १५१०० (टोल-फ्री).',
}
