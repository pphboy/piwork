const settingsPrefix = '/#/core';
const routes = new Map([
    ['/default-work', '/defaults'],
]);
export function settingsHref(path) {
    const [pathname, query] = path.split(/\?(.*)/s, 2);
    const destination = pathname === '/' ? '/runtime' : routes.get(pathname) ?? pathname;
    return settingsPrefix + destination + (query === undefined ? '' : '?' + query);
}
export function settingsLocation(url) {
    if (url.pathname !== '/' || !/^#\/core(?:\/|\?|$)/.test(url.hash))
        return;
    const [pathname, query] = url.hash.slice('#/core'.length).split(/\?(.*)/s, 2);
    return {
        pathname: pathname === '/defaults' ? '/default-work' : pathname || '/runtime',
        search: query === undefined ? '' : '?' + query,
    };
}
//# sourceMappingURL=settings-navigation.js.map