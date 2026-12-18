declare module '*.md' {
  import type { ComponentType, ComponentProps } from 'react'
  const Readme: ComponentType<{ components?: { code?: ComponentType<ComponentProps<'code'>> } }>
  export default Readme
}
