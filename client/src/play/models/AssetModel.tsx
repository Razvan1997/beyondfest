import { Component, type ReactNode, Suspense } from 'react'
import { Fallback } from './Fallback'
import { type AssetModelProps, resolveAsset } from './registry'

/** A model file that fails to load shows the fallback object instead of taking the scene down. */
class ModelErrorBoundary extends Component<{ shadow?: boolean; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): ReactNode {
    return this.state.failed ? <Fallback shadow={this.props.shadow} /> : this.props.children
  }
}

/**
 * The model for an asset key from the server catalog. The interface (props, sizes, rules) is described
 * at the top of registry.tsx. A model that loads a file suspends inside its own boundary, so the rest
 * of the AR scene stays on screen while it loads.
 */
export function AssetModel(props: AssetModelProps) {
  const { key, entry } = resolveAsset(props.assetKey)
  if (!entry.loadsFile) return entry.render(props)
  return (
    <ModelErrorBoundary key={key} shadow={props.shadow}>
      <Suspense fallback={null}>{entry.render(props)}</Suspense>
    </ModelErrorBoundary>
  )
}
