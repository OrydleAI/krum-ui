/**
 * MagneticHandle — Drop-in replacement for ReactFlow <Handle>.
 *
 * Wraps the standard ReactFlow Handle in a transparent `display:contents` div
 * (`.magnetic-handle-wrapper`) so the parent CSS in reactflow-overrides.css can
 * target it for the CirclePlus icon animation via the `::before` pseudo-element.
 *
 * The CirclePlus icon itself lives entirely in CSS (SVG data-URI on `::before`).
 * No Lucide DOM elements are rendered — this keeps the React tree minimal.
 *
 * CRITICAL: Never add conditional pointer-events here.
 * XYFlow depends on handles being consistently resolvable during hydration.
 * All visual feedback (icon, color, scale) is done via CSS only.
 */
import { forwardRef } from 'react';
import { Handle } from '@xyflow/react';
import type { HandleProps } from '@xyflow/react';

export interface MagneticHandleProps extends HandleProps {
  /** Extra class names applied to the outer wrapper div */
  wrapperClassName?: string;
  /** aria-label forwarded to the Handle */
  'aria-label'?: string;
}

/**
 * Transparent wrapper around ReactFlow <Handle>.
 *
 * The `.magnetic-handle-wrapper` class is the CSS hook for icon animation
 * (see reactflow-overrides.css — `::before` pseudo-element on `.react-flow__handle`).
 *
 * The [data-connecting] attribute on the `.archboard-scope` root div (toggled by
 * WorkflowCanvas's onConnectStart / onConnectEnd) triggers the icon to appear
 * on all handles while a connection drag is in progress.
 */
export const MagneticHandle = forwardRef<HTMLDivElement, MagneticHandleProps>(
  function MagneticHandle(
    { wrapperClassName, className, 'aria-label': ariaLabel, ...handleProps },
    _ref
  ) {
    return (
      <div
        className={`magnetic-handle-wrapper${wrapperClassName ? ` ${wrapperClassName}` : ''}`}
        data-handle-id={handleProps.id}
        data-handle-type={handleProps.type}
        data-handle-position={handleProps.position}
      >
        <Handle
          {...handleProps}
          className={className}
          aria-label={ariaLabel}
        />
      </div>
    );
  }
);

MagneticHandle.displayName = 'MagneticHandle';

