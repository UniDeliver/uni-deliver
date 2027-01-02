import { MenuProvider } from '../../../src/features/menu/menu-store';

export default function MenuLayout({ children }: { children: React.ReactNode }) {
  return <MenuProvider>{children}</MenuProvider>;
}
