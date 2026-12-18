/**
 * Adds the public client key (`client_key` query parameter) to requests for the API.
 *
 * Reads the page globals `ClientKey` and `BaseUrl` (script-scope consts declared in layout/footer.php).
 * The system key never reaches the browser; this is only the public client key.
 */

const KEYED_METHODS = ['GET', 'HEAD', 'POST'];
const UNKEYED_ROUTES = ['auth', 'admin', 'applications', '_ops', 'health'];

const readClientKey = () => (typeof ClientKey !== 'undefined' ? ClientKey : null);
const readBaseUrl = () => (typeof BaseUrl !== 'undefined' ? BaseUrl : null);

/**
 * @param {string|URL} url
 * @param {string} [method='GET']
 * @returns {string} the url with `client_key` added when the rule allows, otherwise the input unchanged
 */
export function withClientKey(input, method = 'GET') {
    const url = String(input);
    const key = readClientKey();
    const base = readBaseUrl();
    if (!key || !base) {
        return url;
    }
    if (!KEYED_METHODS.includes(String(method).toUpperCase())) {
        return url;
    }
    const trimmedBase = base.replace(/\/+$/, '');
    if (!url.startsWith(trimmedBase)) {
        return url;
    }
    const rest = url.slice(trimmedBase.length);
    if (rest !== '' && !/^[/?#]/.test(rest)) {
        return url;
    }
    const firstSegment = rest.replace(/^\/+/, '').split(/[/?#]/)[0];
    if (UNKEYED_ROUTES.includes(firstSegment)) {
        return url;
    }
    const hashAt = url.indexOf('#');
    const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
    const fragment = hashAt === -1 ? '' : url.slice(hashAt);
    const queryAt = beforeHash.indexOf('?');
    if (queryAt !== -1) {
        const hasKey = beforeHash
            .slice(queryAt + 1)
            .split('&')
            .some(pair => pair.split('=')[0] === 'client_key');
        if (hasKey) {
            return url;
        }
    }
    const separator = queryAt === -1 ? '?' : beforeHash.endsWith('?') || beforeHash.endsWith('&') ? '' : '&';
    return `${beforeHash}${separator}client_key=${encodeURIComponent(key)}${fragment}`;
}

/**
 * Not used by production code yet: kept as the planned interface for callers that hand `fetch()` a Request.
 * Usage: `fetch(await keyedRequest(request))`.
 *
 * The body of a request that may carry one is buffered, because browsers reject or restrict stream bodies
 * (Firefox and Safari throw; Chrome needs HTTP/2+).
 *
 * @param {Request} request
 * @returns {Promise<Request>} a new Request with the keyed url, or the same one when no key applies
 */
export async function keyedRequest(request) {
    const keyed = withClientKey(request.url, request.method);
    if (keyed === request.url) {
        return request;
    }
    const init = {
        method: request.method,
        headers: request.headers,
        credentials: request.credentials,
        mode: request.mode,
        cache: request.cache,
        redirect: request.redirect,
        referrer: request.referrer,
        referrerPolicy: request.referrerPolicy,
        integrity: request.integrity,
        keepalive: request.keepalive,
        signal: request.signal
    };
    if (!['GET', 'HEAD'].includes(request.method.toUpperCase())) {
        init.body = await request.clone().arrayBuffer();
    }
    return new Request(keyed, init);
}
