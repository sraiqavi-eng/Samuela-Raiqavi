import { IslandRegion, ItineraryDay } from '../types';

import heroMamanucaImg from '../assets/images/places/hero_mamanuca_islands.jpg';
import accCoralCoastImg from '../assets/images/places/acc_2_outrigger_coral_coast.jpg';
import accGrandPacificImg from '../assets/images/places/acc_3_grand_pacific_suva.jpg';
import accSavusavuBayImg from '../assets/images/places/acc_6_savusavu_bay.jpg';
import accWailoaloaNadiImg from '../assets/images/places/acc_7_wailoaloa_nadi.jpg';
import accTaveuniStraitImg from '../assets/images/places/acc_8_taveuni_strait.jpg';
import attrLevukaPortImg from '../assets/images/places/attr_6_levuka_port.jpg';
import reefYasawaCoralImg from '../assets/images/places/reef_yasawa_coral.jpg';
import accNavalaVillageImg from '../assets/images/places/acc_4_navala_village.jpg';
import actTivuaSailingImg from '../assets/images/places/act_5_tivua_sailing.jpg';
import actBeqaSharkDiveImg from '../assets/images/places/act_1_beqa_shark_dive.jpg';

export type TripStyleId = 'all' | 'honeymoon' | 'family' | 'luxury' | 'adventure' | 'culture';

export interface TripStyleOption {
  id: TripStyleId;
  label: string;
  tagline: string;
  listingIds: string[];
}

export const TRIP_STYLE_OPTIONS: TripStyleOption[] = [
  {
    id: 'all',
    label: 'All Travel Styles',
    tagline: 'Every resort, tour, shop, and island transfer across Fiji.',
    listingIds: [],
  },
  {
    id: 'honeymoon',
    label: 'Honeymoon & Romance',
    tagline: 'Adults-only overwater bures, sunset sails, and Savusavu pearls.',
    listingIds: ['acc-1', 'acc-6', 'acc-8', 'food-2', 'act-5', 'attr-1', 'shop-3'],
  },
  {
    id: 'family',
    label: 'Family & Kids Clubs',
    tagline: 'MeiMei nannies, calm lagoon beaches, river safaris, and gardens.',
    listingIds: ['acc-2', 'acc-3', 'attr-1', 'attr-2', 'attr-4', 'act-3', 'trans-2', 'shop-4'],
  },
  {
    id: 'luxury',
    label: 'Luxury & Wellness',
    tagline: 'Five-star spas, botanical dilo oils, fine seafood, and private retreats.',
    listingIds: ['acc-1', 'acc-2', 'acc-3', 'food-3', 'act-5', 'shop-1', 'shop-3'],
  },
  {
    id: 'adventure',
    label: 'Adventure & Diving',
    tagline: 'Beqa shark dives, Cloudbreak surf, Sigatoka dunes, and rainforest hikes.',
    listingIds: ['act-1', 'act-2', 'act-3', 'act-4', 'attr-3', 'acc-5', 'acc-8'],
  },
  {
    id: 'culture',
    label: 'Culture, Markets & Value',
    tagline: 'Navala village bures, traditional masi crafts, lovo feasts, and Nadi stays.',
    listingIds: ['acc-4', 'acc-7', 'food-1', 'food-4', 'attr-5', 'attr-6', 'shop-2', 'shop-4', 'shop-5', 'shop-6'],
  },
];

export interface FijiDealPackage {
  id: string;
  title: string;
  subtitle: string;
  styleTag: Exclude<TripStyleId, 'all'>;
  listingId: string;
  image: string;
  duration: string;
  originalUsd: number;
  dealUsd: number;
  savingsBadge: string;
  travelWindow: string;
  inclusions: string[];
}

export const FIJI_DEALS: FijiDealPackage[] = [
  {
    id: 'deal-mamanuca-overwater',
    title: 'Mamanuca Overwater Sanctuary Escape',
    subtitle: 'Likuliku Lagoon Resort · Malolo Island',
    styleTag: 'honeymoon',
    listingId: 'acc-1',
    image: heroMamanucaImg,
    duration: '5 Nights · Adults Only',
    originalUsd: 4950,
    dealUsd: 3980,
    savingsBadge: 'Save 20%',
    travelWindow: 'May – Nov Travel Window',
    inclusions: [
      'Overwater Bure stay for two',
      'All gourmet island meals & non-motorized watersports',
      'Return South Sea Cruises Port Denarau catamaran',
    ],
  },
  {
    id: 'deal-coral-coast-family',
    title: 'Coral Coast Family & Kids Club Week',
    subtitle: 'Outrigger Fiji Beach Resort · Korotogo',
    styleTag: 'family',
    listingId: 'acc-2',
    image: accCoralCoastImg,
    duration: '6 Nights · Up to 2 Kids Stay & Eat Free',
    originalUsd: 2490,
    dealUsd: 1890,
    savingsBadge: 'Save 24%',
    travelWindow: 'Year-Round Family Special',
    inclusions: [
      '6 nights in Deluxe Ocean View Room',
      'Dedicated MeiMei nanny & Kids Club access',
      'Sigatoka River Safari cultural day excursion discount',
    ],
  },
  {
    id: 'deal-beqa-reef-adventure',
    title: 'Soft Coral & Tiger Shark Dive Combo',
    subtitle: 'Beqa Adventure Divers · Pacific Harbour',
    styleTag: 'adventure',
    listingId: 'act-1',
    image: actBeqaSharkDiveImg,
    duration: '2-Day Guided Dive & Reef Pass',
    originalUsd: 440,
    dealUsd: 345,
    savingsBadge: 'Save 22%',
    travelWindow: 'Daily Departures (Weather Permitting)',
    inclusions: [
      '2-Tank Cathedral Shark Dive in Beqa Marine Park',
      'Marine conservation & Shark Reef sanctuary pass',
      'Surface interval refreshments & full safety briefing',
    ],
  },
  {
    id: 'deal-tivua-island-sail',
    title: 'Tall Ship Island Hopping & Snorkel Pass',
    subtitle: 'Captain Cook Cruises · Tivua Island',
    styleTag: 'luxury',
    listingId: 'act-5',
    image: actTivuaSailingImg,
    duration: 'Full-Day All-Inclusive Sail',
    originalUsd: 145,
    dealUsd: 109,
    savingsBadge: 'Save 25%',
    travelWindow: 'Instant Digital Boarding Pass',
    inclusions: [
      'White-sails schooner voyage from Port Denarau',
      'Tropical island buffet BBQ lunch & kava ceremony',
      'Guided coral reef snorkel & stand-up paddleboards',
    ],
  },
];

export interface IslandRegionGuide {
  regionId: Exclude<IslandRegion, 'all'>;
  name: string;
  tagline: string;
  image: string;
  bestTimeToVisit: string;
  gettingThere: string;
  idealFor: string;
  highlights: string[];
}

export const REGION_GUIDES: IslandRegionGuide[] = [
  {
    regionId: 'mamanucas-yasawas',
    name: 'Mamanuca & Yasawa Islands',
    tagline: 'Powder-white sandbars, iconic floating bars, and dramatic volcanic peaks.',
    image: heroMamanucaImg,
    bestTimeToVisit: 'May – October (dry trade winds, calm glassy lagoons)',
    gettingThere: '25–90 min fast catamaran from Port Denarau or 15 min seaplane from Nadi.',
    idealFor: 'Honeymoons, island hopping, Cloudbreak surf, and Manta Ray swimming.',
    highlights: ['Overwater bures at Malolo', 'Cloud 9 floating pizzeria', 'Drawaqa manta ray channel'],
  },
  {
    regionId: 'viti-levu-west',
    name: 'Nadi, Denarau & Lautoka',
    tagline: 'Fiji’s sunlit gateway with lively markets, marinas, and sunset beach clubs.',
    image: accWailoaloaNadiImg,
    bestTimeToVisit: 'Year-round (sunniest microclimate on Viti Levu)',
    gettingThere: 'Nadi International Airport (NAN) is 15 mins to Nadi Town and 20 mins to Denarau.',
    idealFor: 'First/last nights, marina dining, handicraft markets, and temple visits.',
    highlights: ['Port Denarau Marina', 'Garden of the Sleeping Giant', 'Sri Siva Subramaniya Temple'],
  },
  {
    regionId: 'coral-coast',
    name: 'Coral Coast & Pacific Harbour',
    tagline: '80km of reef-fringed highway, river jetboats, and Fiji’s Adventure Capital.',
    image: accCoralCoastImg,
    bestTimeToVisit: 'April – November (great surf swell & clear shark-dive visibility)',
    gettingThere: '1 to 2.5 hours scenic drive south along Queens Road from Nadi Airport.',
    idealFor: 'Family beach resorts, Beqa shark diving, Lawai pottery, and dune treks.',
    highlights: ['Natadola Beach white sands', 'Beqa Lagoon Shark Dive', 'Sigatoka Sand Dunes & River Safari'],
  },
  {
    regionId: 'suva-east',
    name: 'Suva & Eastern Harbour',
    tagline: 'Vibrant multicultural capital filled with colonial heritage, fashion, and markets.',
    image: accGrandPacificImg,
    bestTimeToVisit: 'June – September (cooler trade breezes; pack a light rain shell)',
    gettingThere: '30 min Fiji Link flight from Nadi to Nausori (SUV) or 3.5h scenic Queens/Kings drive.',
    idealFor: 'Urban culture, Fijian museum, artisan shopping hubs, and live nightlife.',
    highlights: ['Grand Pacific Hotel promenade', 'Suva Municipal Market', 'Cumming Street craft collectives'],
  },
  {
    regionId: 'vanua-levu',
    name: 'Savusavu & Vanua Levu',
    tagline: 'Laid-back yachtsman harbor famed for thermal hot springs and lagoon black pearls.',
    image: accSavusavuBayImg,
    bestTimeToVisit: 'May – October (tranquil Savusavu Bay waters)',
    gettingThere: '60 min domestic Fiji Link Twin Otter flight from Nadi or Suva to Savusavu (SVU).',
    idealFor: 'Sustainable pearl studios, single-origin cacao farms, and boutique eco-resorts.',
    highlights: ['Savusavu Bay Pearl Farms', 'J. Hunter Pearl Showroom', 'Volcanic geothermal hot springs'],
  },
  {
    regionId: 'taveuni',
    name: 'Taveuni — The Garden Island',
    tagline: 'Lush volcanic waterfalls, Rainbow Reef soft corals, and the 180th Meridian Date Line.',
    image: accTaveuniStraitImg,
    bestTimeToVisit: 'June – October for dry trails; year-round for lush waterfalls',
    gettingThere: '85 min scenic flight from Nadi to Matei Airport (TVU) in northern Taveuni.',
    idealFor: 'Hiking Bouma waterfalls, Lavena coastal walks, birdwatching, and reef diving.',
    highlights: ['Tavoro Waterfalls (Bouma Park)', 'Lavena Coastal Walk', 'International Date Line crossing'],
  },
  {
    regionId: 'kadavu-outer',
    name: 'Kadavu, Ovalau & Outer Islands',
    tagline: 'Untouched Astrolabe Reef and UNESCO-listed historic Levuka seaport.',
    image: attrLevukaPortImg,
    bestTimeToVisit: 'May – October (optimal ferry & reef crossing conditions)',
    gettingThere: 'Fiji Link regional hop to Kadavu (KDV) or Patterson Ferry / flight to Ovalau.',
    idealFor: 'Off-the-beaten-path heritage, sea kayaking, and manta/reef conservation.',
    highlights: ['Levuka UNESCO Heritage Town', 'Great Astrolabe Barrier Reef', 'Navala thatched bure heritage'],
  },
];

export interface SustainabilityInitiative {
  id: string;
  title: string;
  tag: string;
  summary: string;
  impactMetric: string;
  image: string;
  actionLabel: string;
  targetListingId: string;
}

export const SUSTAINABILITY_INITIATIVES: SustainabilityInitiative[] = [
  {
    id: 'sust-loloma',
    title: 'Loloma Hour — Travel With Heart',
    tag: 'Reef & Marine Stewardship',
    summary:
      'Dedicate one hour of your Fiji holiday to reef-coral nursery planting, giant clam sanctuaries, or coastal mangrove restoration alongside marine biologists.',
    impactMetric: 'Over 45,000 coral fragments transplanted in Yasawa & Beqa reefs',
    image: reefYasawaCoralImg,
    actionLabel: 'Explore Reef Sanctuaries',
    targetListingId: 'acc-5',
  },
  {
    id: 'sust-village',
    title: 'Community-Led Village Homestays',
    tag: '100% Local Circular Revenue',
    summary:
      'Stays in Navala and Lawai channel accommodation and craft purchases directly into village education, clean solar water systems, and elder welfare.',
    impactMetric: '200+ authentic thatched bures preserved in Navala highlands',
    image: accNavalaVillageImg,
    actionLabel: 'Visit Navala Heritage',
    targetListingId: 'acc-4',
  },
  {
    id: 'sust-shark',
    title: 'Beqa Shark Reef Marine Reserve',
    tag: 'Protected Marine Ecosystem',
    summary:
      'Every dive tag directly funds local coastal qoliqoli fishing-rights lease payments to neighbouring villages—turning former fishing grounds into thriving shark & reef havens.',
    impactMetric: '8+ shark species & 300+ reef fish thriving under village protection',
    image: actBeqaSharkDiveImg,
    actionLabel: 'View Beqa Marine Dive',
    targetListingId: 'act-1',
  },
];

export interface CuratedItineraryTemplate {
  id: string;
  title: string;
  durationLabel: string;
  styleLabel: string;
  summary: string;
  days: ItineraryDay[];
}

export const CURATED_ITINERARIES: CuratedItineraryTemplate[] = [
  {
    id: 'tpl-mamanuca-5day',
    title: '5 Days in the Mamanucas & Nadi',
    durationLabel: '5 Days · Island Hopping',
    styleLabel: 'Honeymoon & Reefs',
    summary: 'Seamless flow from Nadi arrival to Mamanuca overwater lagoons, floating Cloud 9 pizza, and Tivua tall-ship sailing.',
    days: [
      {
        dayNumber: 1,
        title: 'Nadi Arrival & Wailoaloa Sunset',
        notes: 'Clear Nadi Airport customs, collect a Vodafone/Digicel SIM, and settle into coastal Nadi with local kokoda dinner.',
        items: ['trans-1', 'acc-7', 'food-4'],
      },
      {
        dayNumber: 2,
        title: 'Port Denarau Catamaran to Malolo Lagoon',
        notes: 'Board the morning South Sea Cruises catamaran to Likuliku Lagoon sanctuary and paddleboard over the house reef.',
        items: ['trans-2', 'acc-1'],
      },
      {
        dayNumber: 3,
        title: 'Cloud 9 Floating Reef & Sunsets',
        notes: 'Water-taxi across turquoise coral shoals to Cloud 9 for wood-fired pizza and cold coconuts over the lagoon.',
        items: ['food-2'],
      },
      {
        dayNumber: 4,
        title: 'Tivua Island Tall-Ship Day Sail',
        notes: 'Join a white-sails schooner voyage to Tivua Island atoll for snorkeling, lovo buffet, and kava ceremony.',
        items: ['act-5'],
      },
      {
        dayNumber: 5,
        title: 'Nadi Handicraft Market & Departure Souvenirs',
        notes: 'Pick up biosecurity-safe masi tapa cloth and cold-pressed coconut oils in Nadi before your evening flight.',
        items: ['shop-2', 'trans-5'],
      },
    ],
  },
  {
    id: 'tpl-coral-coast-4day',
    title: '4-Day Coral Coast Family & Village Trail',
    durationLabel: '4 Days · Coastal Discovery',
    styleLabel: 'Family & Culture',
    summary: 'Kid-friendly Coral Coast beachfront stays, Sigatoka River jetboats, dunes, traditional pottery, and noble kava tasting.',
    days: [
      {
        dayNumber: 1,
        title: 'Natadola Beach & Coral Coast Resort Check-In',
        notes: 'Stop at golden Natadola Bay for shallow reef swimming on your drive down Queens Road to Korotogo.',
        items: ['attr-1', 'acc-2'],
      },
      {
        dayNumber: 2,
        title: 'Sigatoka River Safari & Lawai Pottery',
        notes: 'Jetboat up the Sigatoka Valley to a welcoming village sevusevu, then watch live terracotta carving at Lawai.',
        items: ['act-3', 'shop-4'],
      },
      {
        dayNumber: 3,
        title: 'Sigatoka Sand Dunes & Pacific Harbour Crafts',
        notes: 'Early morning walk through ancient Lapita dune ridges followed by single-origin cocoa & kava tasting.',
        items: ['attr-3', 'shop-5'],
      },
      {
        dayNumber: 4,
        title: 'Sleeping Giant Orchids & Nadi Farewell',
        notes: 'Drive back via Sabeto valley to stroll tropical orchid boardwalks before heading to the airport.',
        items: ['attr-4', 'trans-1'],
      },
    ],
  },
  {
    id: 'tpl-northern-6day',
    title: '6-Day Taveuni Waterfalls & Savusavu Reefs',
    durationLabel: '6 Days · Eco & Garden Islands',
    styleLabel: 'Adventure & Luxury',
    summary: 'Fiji’s lush northern islands: Bouma National Heritage waterfalls, Lavena coastal hikes, Rainbow Reef, and Savusavu pearl studios.',
    days: [
      {
        dayNumber: 1,
        title: 'Scenic Flight to Taveuni Garden Island',
        notes: 'Fly Fiji Link from Nadi to Matei and settle beside Somosomo Strait overlooking the Rainbow Reef.',
        items: ['trans-4', 'acc-8'],
      },
      {
        dayNumber: 2,
        title: 'Bouma Waterfalls & Natural Rock Slides',
        notes: 'Swim beneath the three-tiered Tavoro Cascades inside Bouma National Heritage Park.',
        items: ['attr-2'],
      },
      {
        dayNumber: 3,
        title: 'Lavena Coastal Rainforest Walk',
        notes: 'Trek across suspension bridges and volcanic beaches to hidden jungle falls.',
        items: ['act-4'],
      },
      {
        dayNumber: 4,
        title: 'Hop to Savusavu Bay & Pearl Studio',
        notes: 'Cross to Vanua Levu’s yachting harbor and browse sustainably farmed natural bronze and green pearls.',
        items: ['acc-6', 'shop-3'],
      },
      {
        dayNumber: 5,
        title: 'Suva Capital Stop & Botanical Studios',
        notes: 'Connect through Suva for colonial sea-wall views at Grand Pacific and cold-pressed coconut botanicals.',
        items: ['acc-3', 'shop-1', 'food-3'],
      },
      {
        dayNumber: 6,
        title: 'Suva Market Curios & Return Flight',
        notes: 'Explore Cumming Street local printers for tailored Bula shirts before connecting onward.',
        items: ['shop-6'],
      },
    ],
  },
];

export const ENTRY_AND_CUSTOMS_GUIDE = {
  gateways: [
    {
      code: 'NAN',
      name: 'Nadi International Airport (Main Hub)',
      details:
        'Serves direct Fiji Airways & partner flights from Los Angeles (LAX), San Francisco (SFO), Dallas (DFW), Vancouver (YVR), Sydney, Melbourne, Brisbane, Auckland, Tokyo, Singapore, and Hong Kong.',
    },
    {
      code: 'SUV',
      name: 'Nausori International Airport (Suva)',
      details:
        'Serves regional Pacific hops and frequent 30-minute Fiji Link Twin Otter / ATR transfers from Nadi to Fiji’s capital city.',
    },
  ],
  visaRules: [
    'Citizens of 100+ countries (including US, UK, EU, Australia, New Zealand, Canada, Japan, and Singapore) receive a FREE 4-month Visitor Permit automatically on arrival.',
    'Passport must remain valid for at least 6 months beyond your intended departure date from Fiji.',
    'Proof of outbound/return ticket and confirmed accommodation address is required at Nadi immigration.',
  ],
  biosecurityRules: [
    {
      item: 'Kava (Yaqona) & Local Pantry Goods',
      rule: 'Commercially vacuum-sealed noble kava pouches and roasted cacao/chocolate are permitted through most international borders when declared.',
    },
    {
      item: 'Carved Timber, Shells & Masi Barkcloth',
      rule: 'Always ask vendors for heat-treated or kiln-dried wood & biosecurity certificates if returning to Australia, New Zealand, or the USA.',
    },
    {
      item: 'Fresh Fruit, Honey & Coral',
      rule: 'Fresh produce cannot leave/enter through quarantine, and collecting live or dead wild reef coral from beaches is strictly illegal.',
    },
  ],
};
