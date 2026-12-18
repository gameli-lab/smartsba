export function notifyFormAutosaveSaved(isAutosave: boolean) {
  if (isAutosave && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('smartsba:form-autosave-saved'))
  }
}
