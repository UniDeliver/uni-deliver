import { Icon } from '../../../components/icons';

export function RestaurantImage({
  name,
  imageUrl,
  className = '',
}: {
  name: string;
  imageUrl?: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={`${name} restaurant image${imageUrl ? '' : ' placeholder'}`}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-mint/70 via-surface-container to-warn-container/60 text-brand ${className}`}
      style={imageUrl ? { backgroundImage: `linear-gradient(#002e1f12, #002e1f12), url("${imageUrl}")`, backgroundPosition: 'center', backgroundSize: 'cover' } : undefined}
    >
      {!imageUrl && <Icon name="store" className="h-8 w-8" />}
    </div>
  );
}
