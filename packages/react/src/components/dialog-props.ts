/**
 * What tells assistive technology a modal's card is a dialog and what it is
 * called. A card shown in the host's page is a region of it instead.
 */
export function dialogProps(label: string, inline = false) {
  return inline
    ? ({ role: 'region', 'aria-label': label } as const)
    : ({ role: 'dialog', 'aria-modal': true, 'aria-label': label } as const);
}
