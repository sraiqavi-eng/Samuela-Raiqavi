export interface ProviderContactRecord {
  listingName: string;
  providerEmail: string;
  providerPhone: string;
}

const PROVIDER_CONTACTS_MAP: Record<string, ProviderContactRecord> = {
  'acc-1': {
    listingName: 'Likuliku Lagoon Resort',
    providerEmail: 'reservations@ahuraresorts.com',
    providerPhone: '+679 672 0978',
  },
  'acc-2': {
    listingName: 'Outrigger Fiji Beach Resort',
    providerEmail: 'reservations@outriggerfiji.com.fj',
    providerPhone: '+679 650 0044',
  },
  'acc-3': {
    listingName: 'Grand Pacific Hotel Suva',
    providerEmail: 'gph@ihg.com',
    providerPhone: '+679 322 2000',
  },
  'acc-4': {
    listingName: 'Navala Village Traditional Homestay',
    providerEmail: 'navala.ecotourism@gmail.com',
    providerPhone: '+679 834 1928',
  },
  'acc-5': {
    listingName: 'Barefoot Manta Island Resort',
    providerEmail: 'manta@barefootfiji.com',
    providerPhone: '+679 666 4848',
  },
  'acc-6': {
    listingName: 'Jean-Michel Cousteau Resort',
    providerEmail: 'info@fijiresort.com',
    providerPhone: '+679 885 0145',
  },
  'acc-7': {
    listingName: 'Smugglers Cove Beach Resort',
    providerEmail: 'reservations@smugglersbeachfiji.com',
    providerPhone: '+679 672 6578',
  },
  'acc-8': {
    listingName: 'Taveuni Island Dive Resort & Holiday Homes',
    providerEmail: 'stay@taveunidiveresort.com',
    providerPhone: '+679 888 0555',
  },
  'food-1': {
    listingName: 'Nadina Authentic Fijian Restaurant',
    providerEmail: 'info@nadinafijian.com',
    providerPhone: '+679 675 0855',
  },
  'food-2': {
    listingName: 'Cloud 9 Floating Bar & Woodfired Pizzeria',
    providerEmail: 'book@cloud9.com.fj',
    providerPhone: '+679 869 7776',
  },
  'food-3': {
    listingName: 'Wicked Walu Seafood Restaurant',
    providerEmail: 'reservations@wickedwaluseafoodrestaurant.com.fj',
    providerPhone: '+679 653 0555',
  },
  'food-4': {
    listingName: "Tu's Place & Takeaway",
    providerEmail: 'reservations@tusplacetakeaway.com.fj',
    providerPhone: '+679 672 5757',
  },
  'food-5': {
    listingName: 'Traps Bar & Nightclub',
    providerEmail: 'reservations@trapsbarnightclub.com.fj',
    providerPhone: '+679 331 2922',
  },
  'trans-1': {
    listingName: 'Nadi Airport Express & Shared Shuttles',
    providerEmail: 'transfers@touristtransportfiji.com',
    providerPhone: '+679 672 2433',
  },
  'trans-2': {
    listingName: 'South Sea Cruises Ferry Catamarans',
    providerEmail: 'info@ssc.com.fj',
    providerPhone: '+679 675 0500',
  },
  'trans-3': {
    listingName: 'Pacific Transport & Sunbeam Coaches (Public Express)',
    providerEmail: 'reservations@pacifictransportsunbeamcoachespublicexpress.com.fj',
    providerPhone: '+679 670 0043',
  },
  'trans-4': {
    listingName: 'Fiji Link (Fiji Airways Domestic Flights)',
    providerEmail: 'reservations@fijilinkfijiairwaysdomesticflights.com.fj',
    providerPhone: '+679 672 0888',
  },
  'trans-5': {
    listingName: 'Licensed Yellow Airport & Town Taxis',
    providerEmail: 'reservations@licensedyellowairporttowntaxis.com.fj',
    providerPhone: '+679 672 2777',
  },
  'trans-6': {
    listingName: 'Patterson Brothers Shipping (Vanua Levu & Ovalau Ferry)',
    providerEmail: 'reservations@pattersonbrothersshippingvanualevuovalauferry.com.fj',
    providerPhone: '+679 331 5644',
  },
  'attr-1': {
    listingName: 'Natadola Beach & Bay',
    providerEmail: 'reservations@natadolabeachbay.com.fj',
    providerPhone: '+679 672 2000',
  },
  'attr-2': {
    listingName: 'Bouma National Heritage Park & Tavoro Falls',
    providerEmail: 'reservations@boumanationalheritageparktavorofalls.com.fj',
    providerPhone: '+679 672 2000',
  },
  'attr-3': {
    listingName: 'Sigatoka Sand Dunes National Park',
    providerEmail: 'reservations@sigatokasanddunesnationalpark.com.fj',
    providerPhone: '+679 672 2000',
  },
  'attr-4': {
    listingName: 'Garden of the Sleeping Giant',
    providerEmail: 'reservations@gardenofthesleepinggiant.com.fj',
    providerPhone: '+679 672 2000',
  },
  'attr-5': {
    listingName: 'Sri Siva Subramaniya Swami Temple',
    providerEmail: 'reservations@srisivasubramaniyaswamitemple.com.fj',
    providerPhone: '+679 672 2000',
  },
  'attr-6': {
    listingName: 'Levuka Historical Port (UNESCO World Heritage Site)',
    providerEmail: 'reservations@levukahistoricalportunescoworldheritagesite.com.fj',
    providerPhone: '+679 672 2000',
  },
  'act-1': {
    listingName: 'Shark Reef Marine Reserve Scuba Diving (Beqa Lagoon)',
    providerEmail: 'dive@fijisharkdive.com',
    providerPhone: '+679 345 0048',
  },
  'act-2': {
    listingName: 'Cloudbreak World-Class Surf Charter',
    providerEmail: 'surffiji@oceanadventures.com',
    providerPhone: '+679 675 0888',
  },
  'act-3': {
    listingName: 'Sigatoka River Safari & Traditional Village Immersion',
    providerEmail: 'reservations@sigatokariversafaritraditionalvillageimmersion.com.fj',
    providerPhone: '+679 650 1721',
  },
  'act-4': {
    listingName: 'Lavena Coastal Walk & Secret Waterfall Swim',
    providerEmail: 'reservations@lavenacoastalwalksecretwaterfallswim.com.fj',
    providerPhone: '+679 888 0033',
  },
  'act-5': {
    listingName: 'Tivua Island Day Sailing Cruise & Coral Planting',
    providerEmail: 'reservations@tivuaislanddaysailingcruisecoralplanting.com.fj',
    providerPhone: '+679 670 1200',
  },
  'event-1': {
    listingName: 'Denarau Sunset Polynesian Fire & Meke Night',
    providerEmail: 'reservations@denarausunsetpolynesianfiremekenight.com.fj',
    providerPhone: '+679 675 0600',
  },
  'event-2': {
    listingName: 'Suva Foreshore Street Food & Night Market',
    providerEmail: 'reservations@suvaforeshorestreetfoodnightmarket.com.fj',
    providerPhone: '+679 672 2000',
  },
  'event-3': {
    listingName: 'Fiji Coral Coast 7s Rugby International Tournament',
    providerEmail: 'reservations@fijicoralcoast7srugbyinternationaltournament.com.fj',
    providerPhone: '+679 672 2000',
  },
  'event-4': {
    listingName: 'Hibiscus Festival Suva (Mother of All Festivals)',
    providerEmail: 'reservations@hibiscusfestivalsuvamotherofallfestivals.com.fj',
    providerPhone: '+679 672 2000',
  },
  'event-5': {
    listingName: 'Musket Cove Fiji Regatta Week & Yacht Race',
    providerEmail: 'reservations@musketcovefijiregattaweekyachtrace.com.fj',
    providerPhone: '+679 672 2000',
  },
  'event-6': {
    listingName: 'Bula Festival Nadi',
    providerEmail: 'reservations@bulafestivalnadi.com.fj',
    providerPhone: '+679 672 2000',
  },
  'vil-1': {
    listingName: 'Navala Village',
    providerEmail: 'navala.ecotourism@gmail.com',
    providerPhone: '+679 834 1928',
  },
  'vil-2': {
    listingName: 'Viseisei Village',
    providerEmail: 'reservations@viseiseivillage.com.fj',
    providerPhone: '+679 666 8211',
  },
  'vil-3': {
    listingName: 'Nakabuta Pottery Village',
    providerEmail: 'reservations@nakabutapotteryvillage.com.fj',
    providerPhone: '+679 650 0988',
  },
  'vil-4': {
    listingName: 'Silana Village & Dolphin Sanctuary',
    providerEmail: 'reservations@silanavillagedolphinsanctuary.com.fj',
    providerPhone: '+679 932 4589',
  },
  'vil-5': {
    listingName: 'Somosomo Village',
    providerEmail: 'reservations@somosomovillage.com.fj',
    providerPhone: '+679 888 0122',
  },
};

export function resolveCanonicalProviderContact(
  listingId: string
): ProviderContactRecord | null {
  return PROVIDER_CONTACTS_MAP[listingId] || null;
}
