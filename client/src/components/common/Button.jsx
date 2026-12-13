const SIZE_CLASSES = {
  xs: 'px-3 py-1.5 text-xs',
  sm: 'px-3.5 py-2 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-4 py-2.5 text-sm'
};

export function getButtonClasses({ variant = 'primary', size = 'md', className = '' } = {}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md disabled:cursor-not-allowed disabled:opacity-55';
  const sizeCls = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  let variantCls;
  if (variant === 'secondary') {
    variantCls = 'btn-secondary';
  } else if (variant === 'danger') {
    variantCls = 'btn-coral bg-danger';
  } else {
    variantCls = 'btn-coral';
  }

  return `${base} ${sizeCls} ${variantCls} ${className}`.trim();
}

/**
 * Global reusable button implementing Signal Coral (#F06B45) primary actions
 * and White/Ivory bordered secondary actions.
 */
export function Button({
  type = 'button',
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      className={getButtonClasses({ variant, size, className })}
      {...rest}
    >
      {children}
    </button>
  );
}
