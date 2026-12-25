import type { ImageSourcePropType } from 'react-native';

export type CategoryId = 'meals' | 'snacks' | 'drinks' | 'essentials';

export interface HomeCategory {
  id: CategoryId;
  label: string;
  icon: 'hamburger' | 'french-fries' | 'cup' | 'basket';
  iconColor: string;
}

export interface OutletPreview {
  id: string;
  name: string;
  tags: string;
  categories: CategoryId[];
  eta: string;
  deliveryFeeLkr: number;
  isOpen: boolean;
  image: ImageSourcePropType;
}

export const HOME_CATEGORIES: HomeCategory[] = [
  { id: 'meals', label: 'Meals', icon: 'hamburger', iconColor: '#E6953B' },
  { id: 'snacks', label: 'Snacks', icon: 'french-fries', iconColor: '#D32F2F' },
  { id: 'drinks', label: 'Drinks', icon: 'cup', iconColor: '#FFA000' },
  { id: 'essentials', label: 'Essentials', icon: 'basket', iconColor: '#F57C00' },
];

/**
 * Contract fixtures matching the Stitch Home screen until the live catalogue
 * read API (DIL-2 / DIL-3) is mounted in backend/src/app.ts.
 */
export const POPULAR_OUTLETS_FIXTURE: OutletPreview[] = [
  {
    id: 'campus-kitchen',
    name: 'Campus Kitchen',
    tags: 'Meals • Rice bowls • Burgers',
    categories: ['meals'],
    eta: '20 - 30 min',
    deliveryFeeLkr: 100,
    isOpen: true,
    image: require('../../../assets/images/home/campus-kitchen.jpg'),
  },
  {
    id: 'town-bites',
    name: 'Town Bites',
    tags: 'Burgers • Snacks • Drinks',
    categories: ['meals', 'snacks', 'drinks'],
    eta: '25 - 35 min',
    deliveryFeeLkr: 120,
    isOpen: true,
    image: require('../../../assets/images/home/town-bites.jpg'),
  },
  {
    id: 'campus-bakehouse',
    name: 'Campus Bakehouse',
    tags: 'Snacks • Pastries • Iced tea',
    categories: ['snacks', 'drinks'],
    eta: '15 - 25 min',
    deliveryFeeLkr: 80,
    isOpen: true,
    image: require('../../../assets/images/home/promo-bowl.jpg'),
  },
  {
    id: 'sabra-mart',
    name: 'Sabra Essentials',
    tags: 'Essentials • Drinks • Quick bites',
    categories: ['essentials', 'drinks', 'snacks'],
    eta: '15 - 20 min',
    deliveryFeeLkr: 90,
    isOpen: true,
    image: require('../../../assets/images/home/campus-kitchen.jpg'),
  },
];
