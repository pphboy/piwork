const settingsPrefix = '/#/core';
const routes = new Map([
    ['/default-work', '/defaults'],
]);
export function settingsHref(path) {
    const [pathname, query] = path.split(/\?(.*)/s, 2);
    const destination = pathname === '/' ? '/runtime' : routes.get(pathname) ?? pathname;
    return settingsPrefix + destination + (query === undefined ? '' : '?' + query);
}
// Match the same resource boundary as the server's legacy bookmark redirects.
// Decode exactly one segment: encoded slashes are legal only inside names such
// as @scope/package, never as an additional route or an ID separator.
function validSettingsPath(pathname) {
    if (['', '/', '/runtime', '/models', '/skills', '/packages', '/defaults', '/about', '/setup'].includes(pathname))
        return true;
    const parts = pathname.split('/');
    const isProvider = parts.length === 4 && parts[1] === 'models' && parts[2] === 'providers';
    if (!isProvider && (parts.length !== 3 || !['models', 'operations', 'skills', 'packages'].includes(parts[1])))
        return false;
    let value;
    try {
        value = decodeURIComponent(parts[isProvider ? 3 : 2]);
    }
    catch {
        return false;
    }
    const name = /^(@[a-z0-9][a-z0-9._-]*\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
    const id = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/;
    return (isProvider || !['skills', 'packages'].includes(parts[1]) ? id : name).test(value);
}
export function settingsLocation(url) {
    if (url.pathname !== '/' || !/^#\/core(?:\/|\?|$)/.test(url.hash))
        return;
    const [pathname, query] = url.hash.slice('#/core'.length).split(/\?(.*)/s, 2);
    if (!validSettingsPath(pathname))
        return;
    return {
        pathname: pathname === '/defaults' ? '/default-work' : pathname === '/' || !pathname ? '/runtime' : pathname,
        search: query === undefined ? '' : '?' + query,
    };
}
//# sourceMappingURL=settings-navigation.js.map