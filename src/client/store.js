/**
 * The dialog's open state, shared by the workspace menu action and the
 * overlay surface without either of them knowing about the other.
 */

/**
 * A minimal external store: one immutable snapshot, synchronous listeners.
 * @returns {{get:()=>object, subscribe:(listener:Function)=>()=>void, open:(workspaceId:string,title:string)=>void, close:()=>void}} the store.
 */
export function createDialogStore() {
  let state = { open: false, workspaceId: null, title: '' }
  const listeners = new Set()
  const emit = () => { for (const listener of listeners) listener() }
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    open(workspaceId, title) {
      state = { open: true, workspaceId, title: title ?? '' }
      emit()
    },
    close() {
      state = { open: false, workspaceId: null, title: '' }
      emit()
    },
  }
}
