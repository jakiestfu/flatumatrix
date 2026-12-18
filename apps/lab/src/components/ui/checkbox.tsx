import type { ComponentProps } from 'react'
import { Checkbox as Primitive } from 'radix-ui'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Checkbox({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return (
    <Primitive.Root
      data-slot="checkbox"
      className={cn(
        'peer size-4 shrink-0 rounded-xs border focus-visible:ring-2 disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <Primitive.Indicator data-slot="checkbox-indicator" className="grid place-content-center">
        <Check className="size-full" strokeWidth={3.5} />
      </Primitive.Indicator>
    </Primitive.Root>
  )
}
