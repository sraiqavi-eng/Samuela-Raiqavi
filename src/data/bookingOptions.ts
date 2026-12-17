export interface BookingOptionSpec {
  name: string;
  pricePerUnit: number;
  description: string;
}

const FJD_TO_USD = 0.45;
const withMarkup = (vendorFjdPrice: number) =>
  vendorFjdPrice === 0 ? 0 : Math.max(2, Math.round(vendorFjdPrice * FJD_TO_USD * 1.05));

const LISTING_OPTIONS_MAP: Record<string, BookingOptionSpec[]> = {
  // Accommodations (nightly rates = vendor rate + 5%)
  'acc-1': [
    { name: 'Deluxe Beachfront Bure', pricePerUnit: withMarkup(1800), description: 'Direct white-sand beachfront access, daybed pavilion, king bed' },
    { name: 'Beachfront Bure with Private Plunge Pool', pricePerUnit: withMarkup(2400), description: 'Private plunge pool, walled courtyard garden, sunset views' },
    { name: 'Over-Water Bure', pricePerUnit: withMarkup(3200), description: 'Iconic overwater lagoon bure perched above the marine sanctuary' },
  ],
  'acc-2': [
    { name: 'Ocean Breeze Room', pricePerUnit: withMarkup(580), description: 'Spacious contemporary room with private balcony & Talai welcome' },
    { name: 'Plantation Bure', pricePerUnit: withMarkup(850), description: 'Traditional Fijian thatched bure with vaulted tapa-lined ceiling' },
    { name: 'Ocean View Suite', pricePerUnit: withMarkup(1150), description: 'Panoramic Coral Coast suite with Talai Butler service' },
  ],
  'acc-3': [
    { name: 'Heritage Room', pricePerUnit: withMarkup(420), description: 'Restored 1914 colonial wing overlooking manicured tropical gardens' },
    { name: 'Harbour View King', pricePerUnit: withMarkup(600), description: "Private verandah facing Suva Harbour and Joske's Thumb mountains" },
    { name: 'Royal Suite', pricePerUnit: withMarkup(850), description: 'Grand harbourfront suite with separate living salon & dining area' },
  ],
  'acc-4': [
    { name: 'Traditional Single Bure', pricePerUnit: withMarkup(95), description: 'Authentic thatched village bure with home-cooked meals & sevusevu' },
    { name: 'Private Family Bure', pricePerUnit: withMarkup(140), description: 'Spacious woven-reed family bure with meals, river swim & village guide' },
  ],
  'acc-5': [
    { name: 'Safari Dorm Tent', pricePerUnit: withMarkup(120), description: 'Social beachfront safari bunk metres from the Manta Ray channel' },
    { name: 'Beachfront Safari Tent', pricePerUnit: withMarkup(220), description: 'Private canvas beachfront tent with queen bed & ocean deck' },
    { name: 'Ensuite Island Bure', pricePerUnit: withMarkup(350), description: 'Private tropical bure with ensuite open-air bathroom & sunrise deck' },
  ],
  'acc-6': [
    { name: 'Gardenview Bure', pricePerUnit: withMarkup(1650), description: 'Luxury eco-bure amidst palms, all-inclusive organic farm dining' },
    { name: 'Oceanfront Bure', pricePerUnit: withMarkup(2150), description: 'Private deck overlooking Savusavu Bay with oceanfront lounge' },
    { name: 'The Villa', pricePerUnit: withMarkup(2800), description: 'Signature clifftop ocean villa with private infinity pool' },
  ],
  'acc-7': [
    { name: 'Premium Dorm', pricePerUnit: withMarkup(140), description: 'Modern air-conditioned beachfront dorm steps from Wailoaloa Beach' },
    { name: 'Self-Contained Studio Apartment', pricePerUnit: withMarkup(200), description: 'Kitchenette studio with private balcony near Nadi Airport' },
    { name: 'Deluxe Ocean View Room', pricePerUnit: withMarkup(280), description: 'Beachfront king room overlooking Nadi Bay and Mamanuca sunsets' },
  ],
  'acc-8': [
    { name: 'Two-Bedroom Ocean Villa', pricePerUnit: withMarkup(490), description: 'Clifftop villa with full kitchen & views over Somosomo Strait' },
    { name: 'Three-Bedroom Plantation Estate', pricePerUnit: withMarkup(980), description: 'Private plunge pool estate overlooking the Rainbow Reef' },
  ],

  // Food & Restaurants (per-person rates = vendor rate + 5%)
  'food-1': [
    { name: 'Traditional Fijian Table (Per Person)', pricePerUnit: withMarkup(35), description: 'Walu Kokoda, Rourou & traditional marina dining reservation' },
    { name: 'Lovo Feast & Cultural Platter (Per Person)', pricePerUnit: withMarkup(65), description: 'Full earth-oven lovo platter, cassava & tropical banana dessert' },
  ],
  'food-2': [
    { name: 'Floating Bar Pass & Woodfired Pizza (Per Person)', pricePerUnit: withMarkup(60), description: 'Platform access with woodfired pizza & reef snorkel gear' },
    { name: 'VIP Sundeck Daybed & Cocktails (Per Person)', pricePerUnit: withMarkup(120), description: 'Reserved upper-deck daybed, woodfired dining & craft cocktails' },
  ],
  'food-3': [
    { name: 'Private Islet Seafood Dinner (Per Person)', pricePerUnit: withMarkup(85), description: 'Fresh line-caught coral trout or chargrill table on the sand' },
    { name: 'Mud Crab & Rock Lobster Tasting (Per Person)', pricePerUnit: withMarkup(160), description: "Chef's island catch platter with garlic butter mud crab & lobster" },
  ],
  'food-4': [
    { name: 'Local Curry & Mahi-Mahi Table (Per Person)', pricePerUnit: withMarkup(18), description: 'Fresh beer-battered mahi-mahi or slow-cooked goat curry & roti' },
    { name: 'Family Seafood & Juice Platter (Per Person)', pricePerUnit: withMarkup(35), description: 'Mixed Fijian & Indo-Fijian feast with fresh papaya lime smoothies' },
  ],
  'food-5': [
    { name: 'Courtyard Entry & Welcome Drink (Per Person)', pricePerUnit: withMarkup(20), description: 'Priority courtyard entry with Fiji Bitter or Island Rum Punch' },
    { name: 'VIP Lounge Table & Drinks Credit (Per Person)', pricePerUnit: withMarkup(50), description: 'Reserved reggae courtyard booth with bar bites & cocktail pitcher' },
  ],

  // Transport (per-person rates = vendor rate + 5%)
  'trans-1': [
    { name: 'Shared Shuttle · Nadi Airport to Denarau', pricePerUnit: withMarkup(25), description: 'Air-conditioned coach directly from arrivals with shell lei greeting' },
    { name: 'Shared Coach · Nadi Airport to Coral Coast', pricePerUnit: withMarkup(55), description: 'Direct highway transfer to Coral Coast & Pacific Harbour resorts' },
    { name: 'Express Coach · Nadi Airport to Suva', pricePerUnit: withMarkup(95), description: 'Full scenic Queens Road airport express transfer to Suva' },
  ],
  'trans-2': [
    { name: 'Mamanuca Islands One-Way Ferry', pricePerUnit: withMarkup(140), description: 'High-speed catamaran from Port Denarau to Mamanuca resorts' },
    { name: 'Yasawa Islands Catamaran Transfer', pricePerUnit: withMarkup(280), description: 'Yasawa Flyer high-speed scenic island transfer' },
  ],
  'trans-3': [
    { name: 'One-Way Express Coach (Nadi - Suva)', pricePerUnit: withMarkup(22.5), description: 'Reserved seat on air-conditioned Coral Coast express coach' },
    { name: 'Return Express Coach Pass (Nadi - Suva)', pricePerUnit: withMarkup(45), description: 'Flexible round-trip coastal highway coach pass' },
  ],
  'trans-4': [
    { name: 'Nadi - Suva Domestic Flight (One Way)', pricePerUnit: withMarkup(160), description: 'Short scenic hop across Viti Levu highlands' },
    { name: 'Outer Islands Flight (Savusavu / Taveuni / Kadavu)', pricePerUnit: withMarkup(350), description: 'Direct reef-view domestic flight with luggage allowance' },
  ],
  'trans-5': [
    { name: 'Airport to Denarau Metered Taxi Voucher', pricePerUnit: withMarkup(25), description: 'Licensed yellow taxi pickup directly outside Nadi arrivals' },
    { name: 'Half-Day Private Town & Mud Pool Taxi', pricePerUnit: withMarkup(90), description: 'Dedicated licensed driver for Nadi Town, Temple & Sabeto' },
  ],
  'trans-6': [
    { name: 'Suva to Ovalau / Levuka (Bus + Ferry)', pricePerUnit: withMarkup(55), description: 'Combined coach to Natovi Jetty and ferry to Buresala' },
    { name: 'Suva to Vanua Levu (Bus + Ferry)', pricePerUnit: withMarkup(75), description: 'Combined coach and roll-on ferry to Nabouwalu' },
  ],

  // Attractions (per-person rates = vendor rate + 5%)
  'attr-1': [
    { name: 'Public Beach Access (Free)', pricePerUnit: 0, description: 'All-tide white-sand lagoon swimming & beach relaxation' },
    { name: 'Guided Beach Horseback Ride & Coconut Tasting', pricePerUnit: withMarkup(45), description: 'Hosted coastal horse ride along Natadola Bay with villagers' },
  ],
  'attr-2': [
    { name: 'Bouma Park & Tavoro Falls Entry Pass', pricePerUnit: withMarkup(30), description: 'Supports Bouma village school & clinic; access to all 3 waterfalls' },
    { name: 'Guided 3-Waterfall Rainforest Hike', pricePerUnit: withMarkup(65), description: 'Includes park entry pass and knowledgeable community trail guide' },
  ],
  'attr-3': [
    { name: 'Sigatoka Sand Dunes Entry Pass', pricePerUnit: withMarkup(15), description: 'National Park trail access to 60m dunes & mahogany forest' },
    { name: 'Guided Lapita Heritage Dune Walk', pricePerUnit: withMarkup(40), description: 'Entry pass plus 2-hour archaeological & coastal vista tour' },
  ],
  'attr-4': [
    { name: 'Garden Entry + Iced Tropical Punch', pricePerUnit: withMarkup(25), description: 'Access to 2,000+ orchid varieties, lily ponds & rainforest walk' },
  ],
  'attr-5': [
    { name: 'Temple Entry & Sarong Loan', pricePerUnit: withMarkup(5), description: 'Includes courtyard entry and traditional sarong loan' },
    { name: 'Entry + Cultural Architecture Walk', pricePerUnit: withMarkup(20), description: 'Guided explanation of Dravidian murals & temple traditions' },
  ],
  'attr-6': [
    { name: 'Self-Guided Heritage Walk (Free)', pricePerUnit: 0, description: 'Explore 19th-century Beach Street & Deed of Cession monument' },
    { name: 'Guided UNESCO Port & Museum Tour', pricePerUnit: withMarkup(35), description: 'Local historian walk through Ovalau colonial landmarks' },
  ],

  // Activities (per-person rates = vendor rate + 5%)
  'act-1': [
    { name: '2-Tank Bull Shark Sanctuary Dive', pricePerUnit: withMarkup(420), description: 'Certified reef dive including marine park conservation levy' },
    { name: 'Full Gear + Marine Conservation Dive Package', pricePerUnit: withMarkup(550), description: '2 shark dives, full rental equipment & surface refreshments' },
  ],
  'act-2': [
    { name: 'Half-Day Cloudbreak Boat Charter', pricePerUnit: withMarkup(190), description: 'Return boat charter from Port Denarau to Tavarua reef break' },
    { name: 'Guided Surf Charter & Rescue Support', pricePerUnit: withMarkup(280), description: 'Experienced reef surf guide, forecast briefing & boat standby' },
  ],
  'act-3': [
    { name: 'Half-Day River Safari & Village Feast', pricePerUnit: withMarkup(295), description: 'Custom jet boat ride, kava sevusevu ceremony & traditional feast' },
    { name: 'Private Small-Group River Safari Charter', pricePerUnit: withMarkup(350), description: 'Priority seating with dedicated village host & photo package' },
  ],
  'act-4': [
    { name: 'Lavena Coastal Walk Trail Pass', pricePerUnit: withMarkup(35), description: 'Community eco-project trail access to twin canyon waterfalls' },
    { name: 'Guided Coastal Walk & Waterfall Swim', pricePerUnit: withMarkup(75), description: 'Includes trail pass, village guide & suspension bridge walk' },
  ],
  'act-5': [
    { name: 'Tivua Island Tall Ship Day Cruise', pricePerUnit: withMarkup(249), description: 'Buffet lunch, coral nursery tour, kayaking & kava ceremony' },
    { name: 'Tivua Island VIP Cruise + Intro Dive', pricePerUnit: withMarkup(340), description: 'Full day cruise plus guided introductory reef dive' },
  ],

  // Villages (per-person rates = vendor rate + 5%)
  'vil-1': [
    { name: 'Navala Village Day Tour & Sevusevu', pricePerUnit: withMarkup(35), description: 'Village entry contribution, Ba River swim & guided hall welcome' },
    { name: 'Overnight Thatched Bure Homestay', pricePerUnit: withMarkup(140), description: 'Includes all 3 home-cooked meals, kava talanoa & host stay' },
  ],

  // Events
  'event-1': [
    { name: 'Open Waterfront Seating (Free)', pricePerUnit: 0, description: 'Free cultural meke & fire knife performance at Port Denarau' },
  ],
  'event-2': [
    { name: 'Free Night Market Entry (Pay Food Stall Direct)', pricePerUnit: 0, description: 'Free entry to Suva Seafront Promenade food & music market' },
    { name: 'Street Food Tasting Voucher', pricePerUnit: withMarkup(15), description: 'Pre-loaded tasting pass for Kokoda, lovo buns & fresh juice' },
  ],
  'event-3': [
    { name: 'Embankment Match Pass', pricePerUnit: withMarkup(15), description: 'Full-day access to Coral Coast 7s rugby at Lawaqa Park' },
    { name: 'Covered Grandstand Match Pass', pricePerUnit: withMarkup(30), description: 'Reserved grandstand seating for international 7s matches' },
  ],
  'event-4': [
    { name: 'Festival Grounds Entry (Free)', pricePerUnit: 0, description: 'Free entry to Albert Park cultural shows & parades' },
  ],
  'event-5': [
    { name: 'Spectator Shoreline Pass (Free)', pricePerUnit: 0, description: 'Free island spectator viewing at Musket Cove Marina' },
    { name: 'Yacht Regatta Hospitality & BBQ Pass', pricePerUnit: withMarkup(65), description: 'Includes island beach BBQ & live band evening pass' },
  ],
  'event-6': [
    { name: 'Bula Festival Grounds Pass', pricePerUnit: withMarkup(5), description: 'Full evening festival access at Prince Charles Park' },
  ],

  // Shopping: Local Entrepreneurs & Souvenirs (rates = vendor rate converted to USD + 5%)
  'shop-1': [
    { name: 'Botanical Gift Duo (Coconut Oil + Soap)', pricePerUnit: withMarkup(45), description: 'Cold-pressed 200ml virgin coconut oil + handmade botanical soap bar' },
    { name: 'Suva Spa Collection Hamper', pricePerUnit: withMarkup(135), description: 'Full coconut & dilo skincare collection wrapped in woven pandanus gift box' },
  ],
  'shop-2': [
    { name: 'Hand-Printed Masi Tapa Wall Piece', pricePerUnit: withMarkup(65), description: 'Authentic mulberry barkcloth wall hanging with traditional geometric stencils' },
    { name: 'Voivoi Woven Tote & Shell Set', pricePerUnit: withMarkup(110), description: 'Artisan woven pandanus carry tote paired with handmade Fijian shell necklace' },
  ],
  'shop-3': [
    { name: 'Savusavu Lagoon Pearl Pendant (Single)', pricePerUnit: withMarkup(290), description: 'Certified natural Fijian lagoon pearl pendant with origin certificate' },
    { name: 'Private Pearl Farm Tour & Pendant Credit', pricePerUnit: withMarkup(480), description: 'Guided Savusavu lagoon pearl farm boat tour plus USD $150 studio credit' },
  ],
  'shop-4': [
    { name: 'Hand-Coiled Lawai Terracotta Vessel', pricePerUnit: withMarkup(55), description: 'Traditional open-fired clay cooking pot or decorative centerpiece' },
    { name: 'Carved Vesi Wood Tanoa Bowl (Medium)', pricePerUnit: withMarkup(220), description: 'Four-legged ceremonial kava bowl carved from solid Fijian vesi hardwood' },
  ],
  'shop-5': [
    { name: 'Noble Yaqona & Cocoa Tasting Pack', pricePerUnit: withMarkup(48), description: '250g noble waka kava pouch, 2 single-origin dark chocolate bars & raw honey' },
    { name: 'Gourmet Fiji Pantry Export Bundle', pricePerUnit: withMarkup(115), description: 'Customs-sealed export gift box of noble kava, 4 cacao bars & rainforest honey' },
  ],
  'shop-6': [
    { name: 'Hand-Block-Printed Bula Shirt or Sulu', pricePerUnit: withMarkup(58), description: 'Locally printed 100% cotton island Bula shirt or traditional sulu-i-ra wrap' },
    { name: 'Suva Heritage Keepsake Bundle', pricePerUnit: withMarkup(125), description: 'Woven pandanus sun hat, Bula wrap & hand-carved timber souvenir set' },
  ],
};

export function getBookingOptionsForListing(listingId: string, category: string): BookingOptionSpec[] {
  if (LISTING_OPTIONS_MAP[listingId]) {
    return LISTING_OPTIONS_MAP[listingId];
  }
  if (category === 'village') {
    return [
      { name: 'Day Cultural Visit & Sevusevu Ceremony', pricePerUnit: withMarkup(65), description: 'Includes village entrance contribution & guided cultural welcome' },
      { name: 'Overnight Traditional Bure Homestay', pricePerUnit: withMarkup(130), description: 'Includes all 3 meals, host family immersion & evening kava talanoa' },
    ];
  }
  return [
    { name: 'Standard Reservation Pass', pricePerUnit: withMarkup(50), description: 'Guaranteed instant booking confirmation' },
  ];
}

export function calculateAuthoritativeBookingPricing(params: {
  listingId: string;
  category: string;
  optionSelected: string;
  startDate: string;
  endDate?: string;
  adults: number;
  children: number;
  paymentMethod: 'credit_card' | 'deposit_online_balance_arrival';
}) {
  const options = getBookingOptionsForListing(params.listingId, params.category);
  const chosenOption =
    options.find((o) => o.name === params.optionSelected) || options[0];

  const adults = Math.max(1, Math.min(20, Math.floor(Number(params.adults) || 1)));
  const children = Math.max(0, Math.min(20, Math.floor(Number(params.children) || 0)));

  let nights = 1;
  if (params.category === 'accommodation' && params.endDate) {
    const start = new Date(params.startDate);
    const end = new Date(params.endDate);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      const diffDays = Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      nights = diffDays > 0 ? Math.min(60, diffDays) : 1;
    }
  }

  const totalPriceFjd =
    params.category === 'accommodation'
      ? Math.round(chosenOption.pricePerUnit * nights)
      : params.category === 'shopping'
        ? Math.round(chosenOption.pricePerUnit * adults)
        : Math.round(chosenOption.pricePerUnit * (adults + children * 0.5));

  const amountDueTodayFjd =
    params.paymentMethod === 'deposit_online_balance_arrival'
      ? Math.round(totalPriceFjd * 0.30)
      : totalPriceFjd;

  const balanceDueFjd = Math.max(0, totalPriceFjd - amountDueTodayFjd);

  return {
    optionSelected: chosenOption.name,
    nights,
    adults,
    children,
    totalPriceFjd,
    amountDueTodayFjd,
    balanceDueFjd,
  };
}
