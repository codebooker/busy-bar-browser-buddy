export function permissionRequestForModule(definition = {}) {
  const request = {};
  if (definition.permission) request.permissions = [definition.permission];
  if (definition.origins?.length) request.origins = [...definition.origins];
  return Object.keys(request).length ? request : null;
}

export async function setModuleEnabled({ id, enabled, definition, permissions, runtime }) {
  const requestedState = Boolean(enabled);
  const request = permissionRequestForModule(definition);
  let permissionWasPresent = false;
  let permissionWasAdded = false;

  if (request) {
    if (requestedState) {
      // Invoke request before yielding so Chrome still recognizes the switch click as a user gesture.
      const containsPromise = permissions.contains(request);
      const requestPromise = permissions.request(request);
      permissionWasPresent = await containsPromise;
      const granted = await requestPromise;
      permissionWasAdded = granted && !permissionWasPresent;
      if (!granted) {
        return { ok: false, cancelled: true, error: "Permission was not granted" };
      }
    } else {
      permissionWasPresent = await permissions.contains(request);
    }
  }

  let result;
  try {
    result = await runtime.sendMessage({ type: "set-module", moduleId: id, enabled: requestedState });
  } catch (error) {
    if (request && permissionWasAdded) await safeRemove(permissions, request);
    throw error;
  }

  if (!result?.ok) {
    if (request && permissionWasAdded) await safeRemove(permissions, request);
    return { ok: false, error: result?.error || "Could not update module" };
  }

  if (request && !requestedState && permissionWasPresent) await safeRemove(permissions, request);
  return { ok: true, moduleConfig: result.moduleConfig };
}

async function safeRemove(permissions, request) {
  try {
    await permissions.remove(request);
  } catch {
    // The module state is authoritative; stale optional access can be revoked later.
  }
}
