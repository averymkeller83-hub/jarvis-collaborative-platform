var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/bundle-pygtcp/checked-fetch.js
var urls = /* @__PURE__ */ new Set();
function checkURL(request, init) {
  const url = request instanceof URL ? request : new URL(
    (typeof request === "string" ? new Request(request, init) : request).url
  );
  if (url.port && url.port !== "443" && url.protocol === "https:") {
    if (!urls.has(url.toString())) {
      urls.add(url.toString());
      console.warn(
        `WARNING: known issue with \`fetch()\` requests to custom HTTPS ports in published Workers:
 - ${url.toString()} - the custom port will be ignored when the Worker is published using the \`wrangler deploy\` command.
`
      );
    }
  }
}
__name(checkURL, "checkURL");
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, argArray) {
    const [request, init] = argArray;
    checkURL(request, init);
    return Reflect.apply(target, thisArg, argArray);
  }
});

// node_modules/hono/dist/compose.js
var compose = /* @__PURE__ */ __name((middleware, onError, onNotFound) => {
  return (context, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context.req.routeIndex = i;
      } else {
        handler = i === middleware.length && next || void 0;
      }
      if (handler) {
        try {
          res = await handler(context, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context.error = err;
            res = await onError(err, context);
            isError = true;
          } else {
            throw err;
          }
        }
      } else {
        if (context.finalized === false && onNotFound) {
          res = await onNotFound(context);
        }
      }
      if (res && (context.finalized === false || isError)) {
        context.res = res;
      }
      return context;
    }
    __name(dispatch, "dispatch");
  };
}, "compose");

// node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = /* @__PURE__ */ Symbol();

// node_modules/hono/dist/utils/body.js
var parseBody = /* @__PURE__ */ __name(async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const headers = request instanceof HonoRequest ? request.raw.headers : request.headers;
  const contentType = headers.get("Content-Type");
  if (contentType?.startsWith("multipart/form-data") || contentType?.startsWith("application/x-www-form-urlencoded")) {
    return parseFormData(request, { all, dot });
  }
  return {};
}, "parseBody");
async function parseFormData(request, options) {
  const formData = await request.formData();
  if (formData) {
    return convertFormDataToBodyData(formData, options);
  }
  return {};
}
__name(parseFormData, "parseFormData");
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  formData.forEach((value, key) => {
    const shouldParseAllValues = options.all || key.endsWith("[]");
    if (!shouldParseAllValues) {
      form[key] = value;
    } else {
      handleParsingAllValues(form, key, value);
    }
  });
  if (options.dot) {
    Object.entries(form).forEach(([key, value]) => {
      const shouldParseDotValues = key.includes(".");
      if (shouldParseDotValues) {
        handleParsingNestedValues(form, key, value);
        delete form[key];
      }
    });
  }
  return form;
}
__name(convertFormDataToBodyData, "convertFormDataToBodyData");
var handleParsingAllValues = /* @__PURE__ */ __name((form, key, value) => {
  if (form[key] !== void 0) {
    if (Array.isArray(form[key])) {
      ;
      form[key].push(value);
    } else {
      form[key] = [form[key], value];
    }
  } else {
    if (!key.endsWith("[]")) {
      form[key] = value;
    } else {
      form[key] = [value];
    }
  }
}, "handleParsingAllValues");
var handleParsingNestedValues = /* @__PURE__ */ __name((form, key, value) => {
  if (/(?:^|\.)__proto__\./.test(key)) {
    return;
  }
  let nestedForm = form;
  const keys = key.split(".");
  keys.forEach((key2, index) => {
    if (index === keys.length - 1) {
      nestedForm[key2] = value;
    } else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
}, "handleParsingNestedValues");

// node_modules/hono/dist/utils/url.js
var splitPath = /* @__PURE__ */ __name((path) => {
  const paths = path.split("/");
  if (paths[0] === "") {
    paths.shift();
  }
  return paths;
}, "splitPath");
var splitRoutingPath = /* @__PURE__ */ __name((routePath) => {
  const { groups, path } = extractGroupsFromPath(routePath);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
}, "splitRoutingPath");
var extractGroupsFromPath = /* @__PURE__ */ __name((path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match2, index) => {
    const mark = `@${index}`;
    groups.push([mark, match2]);
    return mark;
  });
  return { groups, path };
}, "extractGroupsFromPath");
var replaceGroupMarks = /* @__PURE__ */ __name((paths, groups) => {
  for (let i = groups.length - 1; i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1; j >= 0; j--) {
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
    }
  }
  return paths;
}, "replaceGroupMarks");
var patternCache = {};
var getPattern = /* @__PURE__ */ __name((label, next) => {
  if (label === "*") {
    return "*";
  }
  const match2 = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match2) {
    const cacheKey = `${label}#${next}`;
    if (!patternCache[cacheKey]) {
      if (match2[2]) {
        patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [cacheKey, match2[1], new RegExp(`^${match2[2]}(?=/${next})`)] : [label, match2[1], new RegExp(`^${match2[2]}$`)];
      } else {
        patternCache[cacheKey] = [label, match2[1], true];
      }
    }
    return patternCache[cacheKey];
  }
  return null;
}, "getPattern");
var tryDecode = /* @__PURE__ */ __name((str, decoder) => {
  try {
    return decoder(str);
  } catch {
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match2) => {
      try {
        return decoder(match2);
      } catch {
        return match2;
      }
    });
  }
}, "tryDecode");
var tryDecodeURI = /* @__PURE__ */ __name((str) => tryDecode(str, decodeURI), "tryDecodeURI");
var getPath = /* @__PURE__ */ __name((request) => {
  const url = request.url;
  const start = url.indexOf("/", url.indexOf(":") + 4);
  let i = start;
  for (; i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const hashIndex = url.indexOf("#", i);
      const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
      const path = url.slice(start, end);
      return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
    } else if (charCode === 63 || charCode === 35) {
      break;
    }
  }
  return url.slice(start, i);
}, "getPath");
var getPathNoStrict = /* @__PURE__ */ __name((request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
}, "getPathNoStrict");
var mergePath = /* @__PURE__ */ __name((base, sub, ...rest) => {
  if (rest.length) {
    sub = mergePath(sub, ...rest);
  }
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
}, "mergePath");
var checkOptionalParameter = /* @__PURE__ */ __name((path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) {
    return null;
  }
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment)) {
      basePath += "/" + segment;
    } else if (/\:/.test(segment)) {
      if (/\?/.test(segment)) {
        if (results.length === 0 && basePath === "") {
          results.push("/");
        } else {
          results.push(basePath);
        }
        const optionalSegment = segment.replace("?", "");
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else {
        basePath += "/" + segment;
      }
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
}, "checkOptionalParameter");
var _decodeURI = /* @__PURE__ */ __name((value) => {
  if (!/[%+]/.test(value)) {
    return value;
  }
  if (value.indexOf("+") !== -1) {
    value = value.replace(/\+/g, " ");
  }
  return value.indexOf("%") !== -1 ? tryDecode(value, decodeURIComponent_) : value;
}, "_decodeURI");
var _getQueryParam = /* @__PURE__ */ __name((url, key, multiple) => {
  let encoded;
  if (!multiple && key && !/[%+]/.test(key)) {
    let keyIndex2 = url.indexOf("?", 8);
    if (keyIndex2 === -1) {
      return void 0;
    }
    if (!url.startsWith(key, keyIndex2 + 1)) {
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61) {
        const valueIndex = keyIndex2 + key.length + 2;
        const endIndex = url.indexOf("&", valueIndex);
        return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
      } else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) {
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded) {
      return void 0;
    }
  }
  const results = {};
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) {
      valueIndex = -1;
    }
    let name = url.slice(
      keyIndex + 1,
      valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex
    );
    if (encoded) {
      name = _decodeURI(name);
    }
    keyIndex = nextKeyIndex;
    if (name === "") {
      continue;
    }
    let value;
    if (valueIndex === -1) {
      value = "";
    } else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
      if (encoded) {
        value = _decodeURI(value);
      }
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name]))) {
        results[name] = [];
      }
      ;
      results[name].push(value);
    } else {
      results[name] ??= value;
    }
  }
  return key ? results[key] : results;
}, "_getQueryParam");
var getQueryParam = _getQueryParam;
var getQueryParams = /* @__PURE__ */ __name((url, key) => {
  return _getQueryParam(url, key, true);
}, "getQueryParams");
var decodeURIComponent_ = decodeURIComponent;

// node_modules/hono/dist/request.js
var tryDecodeURIComponent = /* @__PURE__ */ __name((str) => tryDecode(str, decodeURIComponent_), "tryDecodeURIComponent");
var HonoRequest = class {
  static {
    __name(this, "HonoRequest");
  }
  /**
   * `.raw` can get the raw Request object.
   *
   * @see {@link https://hono.dev/docs/api/request#raw}
   *
   * @example
   * ```ts
   * // For Cloudflare Workers
   * app.post('/', async (c) => {
   *   const metadata = c.req.raw.cf?.hostMetadata?
   *   ...
   * })
   * ```
   */
  raw;
  #validatedData;
  // Short name of validatedData
  #matchResult;
  routeIndex = 0;
  /**
   * `.path` can get the pathname of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#path}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const pathname = c.req.path // `/about/me`
   * })
   * ```
   */
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
    this.#validatedData = {};
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex][1][key];
    const param = this.#getParamValue(paramKey);
    return param && /\%/.test(param) ? tryDecodeURIComponent(param) : param;
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex][1]);
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value !== void 0) {
        decoded[key] = /\%/.test(value) ? tryDecodeURIComponent(value) : value;
      }
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name) {
      return this.raw.headers.get(name) ?? void 0;
    }
    const headerData = {};
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return this.bodyCache.parsedBody ??= await parseBody(this, options);
  }
  #cachedBody = /* @__PURE__ */ __name((key) => {
    const { bodyCache, raw: raw2 } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody) {
      return cachedBody;
    }
    const anyCachedKey = Object.keys(bodyCache)[0];
    if (anyCachedKey) {
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json") {
          body = JSON.stringify(body);
        }
        return new Response(body)[key]();
      });
    }
    return bodyCache[key] = raw2[key]();
  }, "#cachedBody");
  /**
   * `.json()` can parse Request body of type `application/json`
   *
   * @see {@link https://hono.dev/docs/api/request#json}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.json()
   * })
   * ```
   */
  json() {
    return this.#cachedBody("text").then((text) => JSON.parse(text));
  }
  /**
   * `.text()` can parse Request body of type `text/plain`
   *
   * @see {@link https://hono.dev/docs/api/request#text}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.text()
   * })
   * ```
   */
  text() {
    return this.#cachedBody("text");
  }
  /**
   * `.arrayBuffer()` parse Request body as an `ArrayBuffer`
   *
   * @see {@link https://hono.dev/docs/api/request#arraybuffer}
   *
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.arrayBuffer()
   * })
   * ```
   */
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  /**
   * Parses the request body as a `Blob`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.blob();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#blob
   */
  blob() {
    return this.#cachedBody("blob");
  }
  /**
   * Parses the request body as `FormData`.
   * @example
   * ```ts
   * app.post('/entry', async (c) => {
   *   const body = await c.req.formData();
   * });
   * ```
   * @see https://hono.dev/docs/api/request#formdata
   */
  formData() {
    return this.#cachedBody("formData");
  }
  /**
   * Adds validated data to the request.
   *
   * @param target - The target of the validation.
   * @param data - The validated data to add.
   */
  addValidatedData(target, data) {
    this.#validatedData[target] = data;
  }
  valid(target) {
    return this.#validatedData[target];
  }
  /**
   * `.url()` can get the request url strings.
   *
   * @see {@link https://hono.dev/docs/api/request#url}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const url = c.req.url // `http://localhost:8787/about/me`
   *   ...
   * })
   * ```
   */
  get url() {
    return this.raw.url;
  }
  /**
   * `.method()` can get the method name of the request.
   *
   * @see {@link https://hono.dev/docs/api/request#method}
   *
   * @example
   * ```ts
   * app.get('/about/me', (c) => {
   *   const method = c.req.method // `GET`
   * })
   * ```
   */
  get method() {
    return this.raw.method;
  }
  get [GET_MATCH_RESULT]() {
    return this.#matchResult;
  }
  /**
   * `.matchedRoutes()` can return a matched route in the handler
   *
   * @deprecated
   *
   * Use matchedRoutes helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#matchedroutes}
   *
   * @example
   * ```ts
   * app.use('*', async function logger(c, next) {
   *   await next()
   *   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
   *     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
   *     console.log(
   *       method,
   *       ' ',
   *       path,
   *       ' '.repeat(Math.max(10 - path.length, 0)),
   *       name,
   *       i === c.req.routeIndex ? '<- respond from here' : ''
   *     )
   *   })
   * })
   * ```
   */
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  /**
   * `routePath()` can retrieve the path registered within the handler
   *
   * @deprecated
   *
   * Use routePath helper defined in "hono/route" instead.
   *
   * @see {@link https://hono.dev/docs/api/request#routepath}
   *
   * @example
   * ```ts
   * app.get('/posts/:id', (c) => {
   *   return c.json({ path: c.req.routePath })
   * })
   * ```
   */
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
};

// node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = /* @__PURE__ */ __name((value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
}, "raw");
var resolveCallback = /* @__PURE__ */ __name(async (str, phase, preserveCallbacks, context, buffer) => {
  if (typeof str === "object" && !(str instanceof String)) {
    if (!(str instanceof Promise)) {
      str = str.toString();
    }
    if (str instanceof Promise) {
      str = await str;
    }
  }
  const callbacks = str.callbacks;
  if (!callbacks?.length) {
    return Promise.resolve(str);
  }
  if (buffer) {
    buffer[0] += str;
  } else {
    buffer = [str];
  }
  const resStr = Promise.all(callbacks.map((c) => c({ phase, buffer, context }))).then(
    (res) => Promise.all(
      res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context, buffer))
    ).then(() => buffer[0])
  );
  if (preserveCallbacks) {
    return raw(await resStr, callbacks);
  } else {
    return resStr;
  }
}, "resolveCallback");

// node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = /* @__PURE__ */ __name((contentType, headers) => {
  return {
    "Content-Type": contentType,
    ...headers
  };
}, "setDefaultContentType");
var createResponseInstance = /* @__PURE__ */ __name((body, init) => new Response(body, init), "createResponseInstance");
var Context = class {
  static {
    __name(this, "Context");
  }
  #rawRequest;
  #req;
  /**
   * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
   *
   * @see {@link https://hono.dev/docs/api/context#env}
   *
   * @example
   * ```ts
   * // Environment object for Cloudflare Workers
   * app.get('*', async c => {
   *   const counter = c.env.COUNTER
   * })
   * ```
   */
  env = {};
  #var;
  finalized = false;
  /**
   * `.error` can get the error object from the middleware if the Handler throws an error.
   *
   * @see {@link https://hono.dev/docs/api/context#error}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   await next()
   *   if (c.error) {
   *     // do something...
   *   }
   * })
   * ```
   */
  error;
  #status;
  #executionCtx;
  #res;
  #layout;
  #renderer;
  #notFoundHandler;
  #preparedHeaders;
  #matchResult;
  #path;
  /**
   * Creates an instance of the Context class.
   *
   * @param req - The Request object.
   * @param options - Optional configuration options for the context.
   */
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  /**
   * `.req` is the instance of {@link HonoRequest}.
   */
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#event}
   * The FetchEvent associated with the current request.
   *
   * @throws Will throw an error if the context does not have a FetchEvent.
   */
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no FetchEvent");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#executionctx}
   * The ExecutionContext associated with the current request.
   *
   * @throws Will throw an error if the context does not have an ExecutionContext.
   */
  get executionCtx() {
    if (this.#executionCtx) {
      return this.#executionCtx;
    } else {
      throw Error("This context has no ExecutionContext");
    }
  }
  /**
   * @see {@link https://hono.dev/docs/api/context#res}
   * The Response object for the current request.
   */
  get res() {
    return this.#res ||= createResponseInstance(null, {
      headers: this.#preparedHeaders ??= new Headers()
    });
  }
  /**
   * Sets the Response object for the current request.
   *
   * @param _res - The Response object to set.
   */
  set res(_res) {
    if (this.#res && _res) {
      _res = createResponseInstance(_res.body, _res);
      for (const [k, v] of this.#res.headers.entries()) {
        if (k === "content-type") {
          continue;
        }
        if (k === "set-cookie") {
          const cookies = this.#res.headers.getSetCookie();
          _res.headers.delete("set-cookie");
          for (const cookie of cookies) {
            _res.headers.append("set-cookie", cookie);
          }
        } else {
          _res.headers.set(k, v);
        }
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  /**
   * `.render()` can create a response within a layout.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   return c.render('Hello!')
   * })
   * ```
   */
  render = /* @__PURE__ */ __name((...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  }, "render");
  /**
   * Sets the layout for the response.
   *
   * @param layout - The layout to set.
   * @returns The layout function.
   */
  setLayout = /* @__PURE__ */ __name((layout) => this.#layout = layout, "setLayout");
  /**
   * Gets the current layout for the response.
   *
   * @returns The current layout function.
   */
  getLayout = /* @__PURE__ */ __name(() => this.#layout, "getLayout");
  /**
   * `.setRenderer()` can set the layout in the custom middleware.
   *
   * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
   *
   * @example
   * ```tsx
   * app.use('*', async (c, next) => {
   *   c.setRenderer((content) => {
   *     return c.html(
   *       <html>
   *         <body>
   *           <p>{content}</p>
   *         </body>
   *       </html>
   *     )
   *   })
   *   await next()
   * })
   * ```
   */
  setRenderer = /* @__PURE__ */ __name((renderer) => {
    this.#renderer = renderer;
  }, "setRenderer");
  /**
   * `.header()` can set headers.
   *
   * @see {@link https://hono.dev/docs/api/context#header}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  header = /* @__PURE__ */ __name((name, value, options) => {
    if (this.finalized) {
      this.#res = createResponseInstance(this.#res.body, this.#res);
    }
    const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
    if (value === void 0) {
      headers.delete(name);
    } else if (options?.append) {
      headers.append(name, value);
    } else {
      headers.set(name, value);
    }
  }, "header");
  status = /* @__PURE__ */ __name((status) => {
    this.#status = status;
  }, "status");
  /**
   * `.set()` can set the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   c.set('message', 'Hono is hot!!')
   *   await next()
   * })
   * ```
   */
  set = /* @__PURE__ */ __name((key, value) => {
    this.#var ??= /* @__PURE__ */ new Map();
    this.#var.set(key, value);
  }, "set");
  /**
   * `.get()` can use the value specified by the key.
   *
   * @see {@link https://hono.dev/docs/api/context#set-get}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   const message = c.get('message')
   *   return c.text(`The message is "${message}"`)
   * })
   * ```
   */
  get = /* @__PURE__ */ __name((key) => {
    return this.#var ? this.#var.get(key) : void 0;
  }, "get");
  /**
   * `.var` can access the value of a variable.
   *
   * @see {@link https://hono.dev/docs/api/context#var}
   *
   * @example
   * ```ts
   * const result = c.var.client.oneMethod()
   * ```
   */
  // c.var.propName is a read-only
  get var() {
    if (!this.#var) {
      return {};
    }
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    const responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders ?? new Headers();
    if (typeof arg === "object" && "headers" in arg) {
      const argHeaders = arg.headers instanceof Headers ? arg.headers : new Headers(arg.headers);
      for (const [key, value] of argHeaders) {
        if (key.toLowerCase() === "set-cookie") {
          responseHeaders.append(key, value);
        } else {
          responseHeaders.set(key, value);
        }
      }
    }
    if (headers) {
      for (const [k, v] of Object.entries(headers)) {
        if (typeof v === "string") {
          responseHeaders.set(k, v);
        } else {
          responseHeaders.delete(k);
          for (const v2 of v) {
            responseHeaders.append(k, v2);
          }
        }
      }
    }
    const status = typeof arg === "number" ? arg : arg?.status ?? this.#status;
    return createResponseInstance(data, { status, headers: responseHeaders });
  }
  newResponse = /* @__PURE__ */ __name((...args) => this.#newResponse(...args), "newResponse");
  /**
   * `.body()` can return the HTTP response.
   * You can set headers with `.header()` and set HTTP status code with `.status`.
   * This can also be set in `.text()`, `.json()` and so on.
   *
   * @see {@link https://hono.dev/docs/api/context#body}
   *
   * @example
   * ```ts
   * app.get('/welcome', (c) => {
   *   // Set headers
   *   c.header('X-Message', 'Hello!')
   *   c.header('Content-Type', 'text/plain')
   *   // Set HTTP status code
   *   c.status(201)
   *
   *   // Return the response body
   *   return c.body('Thank you for coming')
   * })
   * ```
   */
  body = /* @__PURE__ */ __name((data, arg, headers) => this.#newResponse(data, arg, headers), "body");
  /**
   * `.text()` can render text as `Content-Type:text/plain`.
   *
   * @see {@link https://hono.dev/docs/api/context#text}
   *
   * @example
   * ```ts
   * app.get('/say', (c) => {
   *   return c.text('Hello!')
   * })
   * ```
   */
  text = /* @__PURE__ */ __name((text, arg, headers) => {
    return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(
      text,
      arg,
      setDefaultContentType(TEXT_PLAIN, headers)
    );
  }, "text");
  /**
   * `.json()` can render JSON as `Content-Type:application/json`.
   *
   * @see {@link https://hono.dev/docs/api/context#json}
   *
   * @example
   * ```ts
   * app.get('/api', (c) => {
   *   return c.json({ message: 'Hello!' })
   * })
   * ```
   */
  json = /* @__PURE__ */ __name((object, arg, headers) => {
    return this.#newResponse(
      JSON.stringify(object),
      arg,
      setDefaultContentType("application/json", headers)
    );
  }, "json");
  html = /* @__PURE__ */ __name((html, arg, headers) => {
    const res = /* @__PURE__ */ __name((html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers)), "res");
    return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
  }, "html");
  /**
   * `.redirect()` can Redirect, default status code is 302.
   *
   * @see {@link https://hono.dev/docs/api/context#redirect}
   *
   * @example
   * ```ts
   * app.get('/redirect', (c) => {
   *   return c.redirect('/')
   * })
   * app.get('/redirect-permanently', (c) => {
   *   return c.redirect('/', 301)
   * })
   * ```
   */
  redirect = /* @__PURE__ */ __name((location, status) => {
    const locationString = String(location);
    this.header(
      "Location",
      // Multibyes should be encoded
      // eslint-disable-next-line no-control-regex
      !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString)
    );
    return this.newResponse(null, status ?? 302);
  }, "redirect");
  /**
   * `.notFound()` can return the Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/context#notfound}
   *
   * @example
   * ```ts
   * app.get('/notfound', (c) => {
   *   return c.notFound()
   * })
   * ```
   */
  notFound = /* @__PURE__ */ __name(() => {
    this.#notFoundHandler ??= () => createResponseInstance();
    return this.#notFoundHandler(this);
  }, "notFound");
};

// node_modules/hono/dist/router.js
var METHOD_NAME_ALL = "ALL";
var METHOD_NAME_ALL_LOWERCASE = "all";
var METHODS = ["get", "post", "put", "delete", "options", "patch"];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {
  static {
    __name(this, "UnsupportedPathError");
  }
};

// node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// node_modules/hono/dist/hono-base.js
var notFoundHandler = /* @__PURE__ */ __name((c) => {
  return c.text("404 Not Found", 404);
}, "notFoundHandler");
var errorHandler = /* @__PURE__ */ __name((err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
}, "errorHandler");
var Hono = class _Hono {
  static {
    __name(this, "_Hono");
  }
  get;
  post;
  put;
  delete;
  options;
  patch;
  all;
  on;
  use;
  /*
    This class is like an abstract class and does not have a router.
    To use it, inherit the class and implement router in the constructor.
  */
  router;
  getPath;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    const allMethods = [...METHODS, METHOD_NAME_ALL_LOWERCASE];
    allMethods.forEach((method) => {
      this[method] = (args1, ...args) => {
        if (typeof args1 === "string") {
          this.#path = args1;
        } else {
          this.#addRoute(method, this.#path, args1);
        }
        args.forEach((handler) => {
          this.#addRoute(method, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          handlers.map((handler) => {
            this.#addRoute(m.toUpperCase(), this.#path, handler);
          });
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string") {
        this.#path = arg1;
      } else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute(METHOD_NAME_ALL, this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone = new _Hono({
      router: this.router,
      getPath: this.getPath
    });
    clone.errorHandler = this.errorHandler;
    clone.#notFoundHandler = this.#notFoundHandler;
    clone.routes = this.routes;
    return clone;
  }
  #notFoundHandler = notFoundHandler;
  // Cannot use `#` because it requires visibility at JavaScript runtime.
  errorHandler = errorHandler;
  /**
   * `.route()` allows grouping other Hono instance in routes.
   *
   * @see {@link https://hono.dev/docs/api/routing#grouping}
   *
   * @param {string} path - base Path
   * @param {Hono} app - other Hono instance
   * @returns {Hono} routed Hono instance
   *
   * @example
   * ```ts
   * const app = new Hono()
   * const app2 = new Hono()
   *
   * app2.get("/user", (c) => c.text("user"))
   * app.route("/api", app2) // GET /api/user
   * ```
   */
  route(path, app2) {
    const subApp = this.basePath(path);
    app2.routes.map((r) => {
      let handler;
      if (app2.errorHandler === errorHandler) {
        handler = r.handler;
      } else {
        handler = /* @__PURE__ */ __name(async (c, next) => (await compose([], app2.errorHandler)(c, () => r.handler(c, next))).res, "handler");
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler);
    });
    return this;
  }
  /**
   * `.basePath()` allows base paths to be specified.
   *
   * @see {@link https://hono.dev/docs/api/routing#base-path}
   *
   * @param {string} path - base Path
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * const api = new Hono().basePath('/api')
   * ```
   */
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  /**
   * `.onError()` handles an error and returns a customized Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#error-handling}
   *
   * @param {ErrorHandler} handler - request Handler for error
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.onError((err, c) => {
   *   console.error(`${err}`)
   *   return c.text('Custom Error Message', 500)
   * })
   * ```
   */
  onError = /* @__PURE__ */ __name((handler) => {
    this.errorHandler = handler;
    return this;
  }, "onError");
  /**
   * `.notFound()` allows you to customize a Not Found Response.
   *
   * @see {@link https://hono.dev/docs/api/hono#not-found}
   *
   * @param {NotFoundHandler} handler - request handler for not-found
   * @returns {Hono} changed Hono instance
   *
   * @example
   * ```ts
   * app.notFound((c) => {
   *   return c.text('Custom 404 Message', 404)
   * })
   * ```
   */
  notFound = /* @__PURE__ */ __name((handler) => {
    this.#notFoundHandler = handler;
    return this;
  }, "notFound");
  /**
   * `.mount()` allows you to mount applications built with other frameworks into your Hono application.
   *
   * @see {@link https://hono.dev/docs/api/hono#mount}
   *
   * @param {string} path - base Path
   * @param {Function} applicationHandler - other Request Handler
   * @param {MountOptions} [options] - options of `.mount()`
   * @returns {Hono} mounted Hono instance
   *
   * @example
   * ```ts
   * import { Router as IttyRouter } from 'itty-router'
   * import { Hono } from 'hono'
   * // Create itty-router application
   * const ittyRouter = IttyRouter()
   * // GET /itty-router/hello
   * ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
   *
   * const app = new Hono()
   * app.mount('/itty-router', ittyRouter.handle)
   * ```
   *
   * @example
   * ```ts
   * const app = new Hono()
   * // Send the request to another application without modification.
   * app.mount('/app', anotherApp, {
   *   replaceRequest: (req) => req,
   * })
   * ```
   */
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function") {
        optionHandler = options;
      } else {
        optionHandler = options.optionHandler;
        if (options.replaceRequest === false) {
          replaceRequest = /* @__PURE__ */ __name((request) => request, "replaceRequest");
        } else {
          replaceRequest = options.replaceRequest;
        }
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = void 0;
      try {
        executionContext = c.executionCtx;
      } catch {
      }
      return [c.env, executionContext];
    };
    replaceRequest ||= (() => {
      const mergedPath = mergePath(this._basePath, path);
      const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
      return (request) => {
        const url = new URL(request.url);
        url.pathname = url.pathname.slice(pathPrefixLength) || "/";
        return new Request(url, request);
      };
    })();
    const handler = /* @__PURE__ */ __name(async (c, next) => {
      const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
      if (res) {
        return res;
      }
      await next();
    }, "handler");
    this.#addRoute(METHOD_NAME_ALL, mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler) {
    method = method.toUpperCase();
    path = mergePath(this._basePath, path);
    const r = { basePath: this._basePath, path, method, handler };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error) {
      return this.errorHandler(err, c);
    }
    throw err;
  }
  #dispatch(request, executionCtx, env, method) {
    if (method === "HEAD") {
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
    }
    const path = this.getPath(request, { env });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then(
        (resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))
      ).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context = await composed(c);
        if (!context.finalized) {
          throw new Error(
            "Context is not finalized. Did you forget to return a Response object or `await next()`?"
          );
        }
        return context.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  /**
   * `.fetch()` will be entry point of your app.
   *
   * @see {@link https://hono.dev/docs/api/hono#fetch}
   *
   * @param {Request} request - request Object of request
   * @param {Env} Env - env Object
   * @param {ExecutionContext} - context of execution
   * @returns {Response | Promise<Response>} response of request
   *
   */
  fetch = /* @__PURE__ */ __name((request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  }, "fetch");
  /**
   * `.request()` is a useful method for testing.
   * You can pass a URL or pathname to send a GET request.
   * app will return a Response object.
   * ```ts
   * test('GET /hello is ok', async () => {
   *   const res = await app.request('/hello')
   *   expect(res.status).toBe(200)
   * })
   * ```
   * @see https://hono.dev/docs/api/hono#request
   */
  request = /* @__PURE__ */ __name((input, requestInit, Env, executionCtx) => {
    if (input instanceof Request) {
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    }
    input = input.toString();
    return this.fetch(
      new Request(
        /^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`,
        requestInit
      ),
      Env,
      executionCtx
    );
  }, "request");
  /**
   * `.fire()` automatically adds a global fetch event listener.
   * This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
   * @deprecated
   * Use `fire` from `hono/service-worker` instead.
   * ```ts
   * import { Hono } from 'hono'
   * import { fire } from 'hono/service-worker'
   *
   * const app = new Hono()
   * // ...
   * fire(app)
   * ```
   * @see https://hono.dev/docs/api/hono#fire
   * @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
   * @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
   */
  fire = /* @__PURE__ */ __name(() => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
    });
  }, "fire");
};

// node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
  const matchers = this.buildAllMatchers();
  const match2 = /* @__PURE__ */ __name(((method2, path2) => {
    const matcher = matchers[method2] || matchers[METHOD_NAME_ALL];
    const staticMatch = matcher[2][path2];
    if (staticMatch) {
      return staticMatch;
    }
    const match3 = path2.match(matcher[0]);
    if (!match3) {
      return [[], emptyParam];
    }
    const index = match3.indexOf("", 1);
    return [matcher[1][index], match3];
  }), "match2");
  this.match = match2;
  return match2(method, path);
}
__name(match, "match");

// node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = ".*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = /* @__PURE__ */ Symbol();
var regExpMetaChars = new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1) {
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  }
  if (b.length === 1) {
    return 1;
  }
  if (a === ONLY_WILDCARD_REG_EXP_STR || a === TAIL_WILDCARD_REG_EXP_STR) {
    return 1;
  } else if (b === ONLY_WILDCARD_REG_EXP_STR || b === TAIL_WILDCARD_REG_EXP_STR) {
    return -1;
  }
  if (a === LABEL_REG_EXP_STR) {
    return 1;
  } else if (b === LABEL_REG_EXP_STR) {
    return -1;
  }
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
__name(compareKey, "compareKey");
var Node = class _Node {
  static {
    __name(this, "_Node");
  }
  #index;
  #varIndex;
  #children = /* @__PURE__ */ Object.create(null);
  insert(tokens, index, paramMap, context, pathErrorCheckOnly) {
    if (tokens.length === 0) {
      if (this.#index !== void 0) {
        throw PATH_ERROR;
      }
      if (pathErrorCheckOnly) {
        return;
      }
      this.#index = index;
      return;
    }
    const [token, ...restTokens] = tokens;
    const pattern = token === "*" ? restTokens.length === 0 ? ["", "", ONLY_WILDCARD_REG_EXP_STR] : ["", "", LABEL_REG_EXP_STR] : token === "/*" ? ["", "", TAIL_WILDCARD_REG_EXP_STR] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
    let node;
    if (pattern) {
      const name = pattern[1];
      let regexpStr = pattern[2] || LABEL_REG_EXP_STR;
      if (name && pattern[2]) {
        if (regexpStr === ".*") {
          throw PATH_ERROR;
        }
        regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
        if (/\((?!\?:)/.test(regexpStr)) {
          throw PATH_ERROR;
        }
      }
      node = this.#children[regexpStr];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[regexpStr] = new _Node();
        if (name !== "") {
          node.#varIndex = context.varIndex++;
        }
      }
      if (!pathErrorCheckOnly && name !== "") {
        paramMap.push([name, node.#varIndex]);
      }
    } else {
      node = this.#children[token];
      if (!node) {
        if (Object.keys(this.#children).some(
          (k) => k.length > 1 && k !== ONLY_WILDCARD_REG_EXP_STR && k !== TAIL_WILDCARD_REG_EXP_STR
        )) {
          throw PATH_ERROR;
        }
        if (pathErrorCheckOnly) {
          return;
        }
        node = this.#children[token] = new _Node();
      }
    }
    node.insert(restTokens, index, paramMap, context, pathErrorCheckOnly);
  }
  buildRegExpStr() {
    const childKeys = Object.keys(this.#children).sort(compareKey);
    const strList = childKeys.map((k) => {
      const c = this.#children[k];
      return (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + c.buildRegExpStr();
    });
    if (typeof this.#index === "number") {
      strList.unshift(`#${this.#index}`);
    }
    if (strList.length === 0) {
      return "";
    }
    if (strList.length === 1) {
      return strList[0];
    }
    return "(?:" + strList.join("|") + ")";
  }
};

// node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
  static {
    __name(this, "Trie");
  }
  #context = { varIndex: 0 };
  #root = new Node();
  insert(path, index, pathErrorCheckOnly) {
    const paramAssoc = [];
    const groups = [];
    for (let i = 0; ; ) {
      let replaced = false;
      path = path.replace(/\{[^}]+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced) {
        break;
      }
    }
    const tokens = path.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1; j >= 0; j--) {
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
      }
    }
    this.#root.insert(tokens, index, paramAssoc, this.#context, pathErrorCheckOnly);
    return paramAssoc;
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "") {
      return [/^$/, [], []];
    }
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== void 0) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== void 0) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [new RegExp(`^${regexp}`), indexReplacementMap, paramReplacementMap];
  }
};

// node_modules/hono/dist/router/reg-exp-router/router.js
var nullMatcher = [/^$/, [], /* @__PURE__ */ Object.create(null)];
var wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
function buildWildcardRegExp(path) {
  return wildcardRegExpCache[path] ??= new RegExp(
    path === "*" ? "" : `^${path.replace(
      /\/\*$|([.\\+*[^\]$()])/g,
      (_, metaChar) => metaChar ? `\\${metaChar}` : "(?:|/.*)"
    )}$`
  );
}
__name(buildWildcardRegExp, "buildWildcardRegExp");
function clearWildcardRegExpCache() {
  wildcardRegExpCache = /* @__PURE__ */ Object.create(null);
}
__name(clearWildcardRegExpCache, "clearWildcardRegExpCache");
function buildMatcherFromPreprocessedRoutes(routes) {
  const trie = new Trie();
  const handlerData = [];
  if (routes.length === 0) {
    return nullMatcher;
  }
  const routesWithStaticPathFlag = routes.map(
    (route) => [!/\*|\/:/.test(route[0]), ...route]
  ).sort(
    ([isStaticA, pathA], [isStaticB, pathB]) => isStaticA ? 1 : isStaticB ? -1 : pathA.length - pathB.length
  );
  const staticMap = /* @__PURE__ */ Object.create(null);
  for (let i = 0, j = -1, len = routesWithStaticPathFlag.length; i < len; i++) {
    const [pathErrorCheckOnly, path, handlers] = routesWithStaticPathFlag[i];
    if (pathErrorCheckOnly) {
      staticMap[path] = [handlers.map(([h]) => [h, /* @__PURE__ */ Object.create(null)]), emptyParam];
    } else {
      j++;
    }
    let paramAssoc;
    try {
      paramAssoc = trie.insert(path, j, pathErrorCheckOnly);
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
    if (pathErrorCheckOnly) {
      continue;
    }
    handlerData[j] = handlers.map(([h, paramCount]) => {
      const paramIndexMap = /* @__PURE__ */ Object.create(null);
      paramCount -= 1;
      for (; paramCount >= 0; paramCount--) {
        const [key, value] = paramAssoc[paramCount];
        paramIndexMap[key] = value;
      }
      return [h, paramIndexMap];
    });
  }
  const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
  for (let i = 0, len = handlerData.length; i < len; i++) {
    for (let j = 0, len2 = handlerData[i].length; j < len2; j++) {
      const map = handlerData[i][j]?.[1];
      if (!map) {
        continue;
      }
      const keys = Object.keys(map);
      for (let k = 0, len3 = keys.length; k < len3; k++) {
        map[keys[k]] = paramReplacementMap[map[keys[k]]];
      }
    }
  }
  const handlerMap = [];
  for (const i in indexReplacementMap) {
    handlerMap[i] = handlerData[indexReplacementMap[i]];
  }
  return [regexp, handlerMap, staticMap];
}
__name(buildMatcherFromPreprocessedRoutes, "buildMatcherFromPreprocessedRoutes");
function findMiddleware(middleware, path) {
  if (!middleware) {
    return void 0;
  }
  for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) {
    if (buildWildcardRegExp(k).test(path)) {
      return [...middleware[k]];
    }
  }
  return void 0;
}
__name(findMiddleware, "findMiddleware");
var RegExpRouter = class {
  static {
    __name(this, "RegExpRouter");
  }
  name = "RegExpRouter";
  #middleware;
  #routes;
  constructor() {
    this.#middleware = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
    this.#routes = { [METHOD_NAME_ALL]: /* @__PURE__ */ Object.create(null) };
  }
  add(method, path, handler) {
    const middleware = this.#middleware;
    const routes = this.#routes;
    if (!middleware || !routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    if (!middleware[method]) {
      ;
      [middleware, routes].forEach((handlerMap) => {
        handlerMap[method] = /* @__PURE__ */ Object.create(null);
        Object.keys(handlerMap[METHOD_NAME_ALL]).forEach((p) => {
          handlerMap[method][p] = [...handlerMap[METHOD_NAME_ALL][p]];
        });
      });
    }
    if (path === "/*") {
      path = "*";
    }
    const paramCount = (path.match(/\/:/g) || []).length;
    if (/\*$/.test(path)) {
      const re = buildWildcardRegExp(path);
      if (method === METHOD_NAME_ALL) {
        Object.keys(middleware).forEach((m) => {
          middleware[m][path] ||= findMiddleware(middleware[m], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
        });
      } else {
        middleware[method][path] ||= findMiddleware(middleware[method], path) || findMiddleware(middleware[METHOD_NAME_ALL], path) || [];
      }
      Object.keys(middleware).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(middleware[m]).forEach((p) => {
            re.test(p) && middleware[m][p].push([handler, paramCount]);
          });
        }
      });
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          Object.keys(routes[m]).forEach(
            (p) => re.test(p) && routes[m][p].push([handler, paramCount])
          );
        }
      });
      return;
    }
    const paths = checkOptionalParameter(path) || [path];
    for (let i = 0, len = paths.length; i < len; i++) {
      const path2 = paths[i];
      Object.keys(routes).forEach((m) => {
        if (method === METHOD_NAME_ALL || method === m) {
          routes[m][path2] ||= [
            ...findMiddleware(middleware[m], path2) || findMiddleware(middleware[METHOD_NAME_ALL], path2) || []
          ];
          routes[m][path2].push([handler, paramCount - len + i + 1]);
        }
      });
    }
  }
  match = match;
  buildAllMatchers() {
    const matchers = /* @__PURE__ */ Object.create(null);
    Object.keys(this.#routes).concat(Object.keys(this.#middleware)).forEach((method) => {
      matchers[method] ||= this.#buildMatcher(method);
    });
    this.#middleware = this.#routes = void 0;
    clearWildcardRegExpCache();
    return matchers;
  }
  #buildMatcher(method) {
    const routes = [];
    let hasOwnRoute = method === METHOD_NAME_ALL;
    [this.#middleware, this.#routes].forEach((r) => {
      const ownRoute = r[method] ? Object.keys(r[method]).map((path) => [path, r[method][path]]) : [];
      if (ownRoute.length !== 0) {
        hasOwnRoute ||= true;
        routes.push(...ownRoute);
      } else if (method !== METHOD_NAME_ALL) {
        routes.push(
          ...Object.keys(r[METHOD_NAME_ALL]).map((path) => [path, r[METHOD_NAME_ALL][path]])
        );
      }
    });
    if (!hasOwnRoute) {
      return null;
    } else {
      return buildMatcherFromPreprocessedRoutes(routes);
    }
  }
};

// node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
  static {
    __name(this, "SmartRouter");
  }
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    }
    this.#routes.push([method, path, handler]);
  }
  match(method, path) {
    if (!this.#routes) {
      throw new Error("Fatal error");
    }
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (; i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length; i2 < len2; i2++) {
          router.add(...routes[i2]);
        }
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue;
        }
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = void 0;
      break;
    }
    if (i === len) {
      throw new Error("Fatal error");
    }
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1) {
      throw new Error("No active router has been determined yet.");
    }
    return this.#routers[0];
  }
};

// node_modules/hono/dist/router/trie-router/node.js
var emptyParams = /* @__PURE__ */ Object.create(null);
var hasChildren = /* @__PURE__ */ __name((children) => {
  for (const _ in children) {
    return true;
  }
  return false;
}, "hasChildren");
var Node2 = class _Node2 {
  static {
    __name(this, "_Node");
  }
  #methods;
  #children;
  #patterns;
  #order = 0;
  #params = emptyParams;
  constructor(method, handler, children) {
    this.#children = children || /* @__PURE__ */ Object.create(null);
    this.#methods = [];
    if (method && handler) {
      const m = /* @__PURE__ */ Object.create(null);
      m[method] = { handler, possibleKeys: [], score: 0 };
      this.#methods = [m];
    }
    this.#patterns = [];
  }
  insert(method, path, handler) {
    this.#order = ++this.#order;
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = [];
    for (let i = 0, len = parts.length; i < len; i++) {
      const p = parts[i];
      const nextP = parts[i + 1];
      const pattern = getPattern(p, nextP);
      const key = Array.isArray(pattern) ? pattern[0] : p;
      if (key in curNode.#children) {
        curNode = curNode.#children[key];
        if (pattern) {
          possibleKeys.push(pattern[1]);
        }
        continue;
      }
      curNode.#children[key] = new _Node2();
      if (pattern) {
        curNode.#patterns.push(pattern);
        possibleKeys.push(pattern[1]);
      }
      curNode = curNode.#children[key];
    }
    curNode.#methods.push({
      [method]: {
        handler,
        possibleKeys: possibleKeys.filter((v, i, a) => a.indexOf(v) === i),
        score: this.#order
      }
    });
    return curNode;
  }
  #pushHandlerSets(handlerSets, node, method, nodeParams, params) {
    for (let i = 0, len = node.#methods.length; i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m[METHOD_NAME_ALL];
      const processedSet = {};
      if (handlerSet !== void 0) {
        handlerSet.params = /* @__PURE__ */ Object.create(null);
        handlerSets.push(handlerSet);
        if (nodeParams !== emptyParams || params && params !== emptyParams) {
          for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
            const key = handlerSet.possibleKeys[i2];
            const processed = processedSet[handlerSet.score];
            handlerSet.params[key] = params?.[key] && !processed ? params[key] : nodeParams[key] ?? params?.[key];
            processedSet[handlerSet.score] = true;
          }
        }
      }
    }
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    const curNode = this;
    let curNodes = [curNode];
    const parts = splitPath(path);
    const curNodesQueue = [];
    const len = parts.length;
    let partOffsets = null;
    for (let i = 0; i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length; j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"]) {
              this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
            }
            this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
          } else {
            tempNodes.push(nextNode);
          }
        }
        for (let k = 0, len3 = node.#patterns.length; k < len3; k++) {
          const pattern = node.#patterns[k];
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (pattern === "*") {
            const astNode = node.#children["*"];
            if (astNode) {
              this.#pushHandlerSets(handlerSets, astNode, method, node.#params);
              astNode.#params = params;
              tempNodes.push(astNode);
            }
            continue;
          }
          const [key, name, matcher] = pattern;
          if (!part && !(matcher instanceof RegExp)) {
            continue;
          }
          const child = node.#children[key];
          if (matcher instanceof RegExp) {
            if (partOffsets === null) {
              partOffsets = new Array(len);
              let offset = path[0] === "/" ? 1 : 0;
              for (let p = 0; p < len; p++) {
                partOffsets[p] = offset;
                offset += parts[p].length + 1;
              }
            }
            const restPathString = path.substring(partOffsets[i]);
            const m = matcher.exec(restPathString);
            if (m) {
              params[name] = m[0];
              this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
              if (hasChildren(child.#children)) {
                child.#params = params;
                const componentCount = m[0].match(/\//)?.length ?? 0;
                const targetCurNodes = curNodesQueue[componentCount] ||= [];
                targetCurNodes.push(child);
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            params[name] = part;
            if (isLast) {
              this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
              if (child.#children["*"]) {
                this.#pushHandlerSets(
                  handlerSets,
                  child.#children["*"],
                  method,
                  params,
                  node.#params
                );
              }
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      const shifted = curNodesQueue.shift();
      curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
    }
    if (handlerSets.length > 1) {
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    }
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
};

// node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
  static {
    __name(this, "TrieRouter");
  }
  name = "TrieRouter";
  #node;
  constructor() {
    this.#node = new Node2();
  }
  add(method, path, handler) {
    const results = checkOptionalParameter(path);
    if (results) {
      for (let i = 0, len = results.length; i < len; i++) {
        this.#node.insert(method, results[i], handler);
      }
      return;
    }
    this.#node.insert(method, path, handler);
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
};

// node_modules/hono/dist/hono.js
var Hono2 = class extends Hono {
  static {
    __name(this, "Hono");
  }
  /**
   * Creates an instance of the Hono class.
   *
   * @param options - Optional configuration options for the Hono instance.
   */
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({
      routers: [new RegExpRouter(), new TrieRouter()]
    });
  }
};

// node_modules/hono/dist/middleware/cors/index.js
var cors = /* @__PURE__ */ __name((options) => {
  const defaults = {
    origin: "*",
    allowMethods: ["GET", "HEAD", "PUT", "POST", "DELETE", "PATCH"],
    allowHeaders: [],
    exposeHeaders: []
  };
  const opts = {
    ...defaults,
    ...options
  };
  const findAllowOrigin = ((optsOrigin) => {
    if (typeof optsOrigin === "string") {
      if (optsOrigin === "*") {
        return () => optsOrigin;
      } else {
        return (origin) => optsOrigin === origin ? origin : null;
      }
    } else if (typeof optsOrigin === "function") {
      return optsOrigin;
    } else {
      return (origin) => optsOrigin.includes(origin) ? origin : null;
    }
  })(opts.origin);
  const findAllowMethods = ((optsAllowMethods) => {
    if (typeof optsAllowMethods === "function") {
      return optsAllowMethods;
    } else if (Array.isArray(optsAllowMethods)) {
      return () => optsAllowMethods;
    } else {
      return () => [];
    }
  })(opts.allowMethods);
  return /* @__PURE__ */ __name(async function cors2(c, next) {
    function set(key, value) {
      c.res.headers.set(key, value);
    }
    __name(set, "set");
    const allowOrigin = await findAllowOrigin(c.req.header("origin") || "", c);
    if (allowOrigin) {
      set("Access-Control-Allow-Origin", allowOrigin);
    }
    if (opts.credentials) {
      set("Access-Control-Allow-Credentials", "true");
    }
    if (opts.exposeHeaders?.length) {
      set("Access-Control-Expose-Headers", opts.exposeHeaders.join(","));
    }
    if (c.req.method === "OPTIONS") {
      if (opts.origin !== "*") {
        set("Vary", "Origin");
      }
      if (opts.maxAge != null) {
        set("Access-Control-Max-Age", opts.maxAge.toString());
      }
      const allowMethods = await findAllowMethods(c.req.header("origin") || "", c);
      if (allowMethods.length) {
        set("Access-Control-Allow-Methods", allowMethods.join(","));
      }
      let headers = opts.allowHeaders;
      if (!headers?.length) {
        const requestHeaders = c.req.header("Access-Control-Request-Headers");
        if (requestHeaders) {
          headers = requestHeaders.split(/\s*,\s*/);
        }
      }
      if (headers?.length) {
        set("Access-Control-Allow-Headers", headers.join(","));
        c.res.headers.append("Vary", "Access-Control-Request-Headers");
      }
      c.res.headers.delete("Content-Length");
      c.res.headers.delete("Content-Type");
      return new Response(null, {
        headers: c.res.headers,
        status: 204,
        statusText: "No Content"
      });
    }
    await next();
    if (opts.origin !== "*") {
      c.header("Vary", "Origin", { append: true });
    }
  }, "cors2");
}, "cors");

// src/routes/projects.ts
var projectRoutes = new Hono2();
projectRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM projects ORDER BY updated_at DESC"
  ).all();
  return c.json(results);
});
projectRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const result = await c.env.DB.prepare(
    "SELECT * FROM projects WHERE id = ?"
  ).bind(id).first();
  if (!result) return c.json({ error: "Not found" }, 404);
  return c.json(result);
});
projectRoutes.post("/", async (c) => {
  const body = await c.req.json();
  const id = `proj-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO projects (id, name, path, description, status, created_at, updated_at, agent_count, last_activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, body.name, body.path, body.description || null, "active", now, now, 0, now).run();
  const project = await c.env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
  return c.json(project, 201);
});
projectRoutes.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const sets = ["updated_at = ?"];
  const values = [now];
  if (body.name !== void 0) {
    sets.push("name = ?");
    values.push(body.name);
  }
  if (body.description !== void 0) {
    sets.push("description = ?");
    values.push(body.description);
  }
  if (body.status !== void 0) {
    sets.push("status = ?");
    values.push(body.status);
  }
  values.push(id);
  await c.env.DB.prepare(
    `UPDATE projects SET ${sets.join(", ")} WHERE id = ?`
  ).bind(...values).run();
  const project = await c.env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
  return c.json(project);
});
projectRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(id).run();
  return c.json({ success: true });
});

// src/routes/agents.ts
var agentRoutes = new Hono2();
agentRoutes.get("/", async (c) => {
  const projectId = c.req.query("projectId");
  const status = c.req.query("status");
  let sql = "SELECT * FROM agents WHERE 1=1";
  const params = [];
  if (projectId) {
    sql += " AND project_id = ?";
    params.push(projectId);
  }
  if (status) {
    sql += " AND status = ?";
    params.push(status);
  }
  sql += " ORDER BY spawned_at DESC";
  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  const agents = (results || []).map((a) => ({
    ...a,
    tags: typeof a.tags === "string" ? JSON.parse(a.tags) : a.tags
  }));
  return c.json(agents);
});
agentRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const result = await c.env.DB.prepare("SELECT * FROM agents WHERE id = ?").bind(id).first();
  if (!result) return c.json({ error: "Not found" }, 404);
  const agent = {
    ...result,
    tags: typeof result.tags === "string" ? JSON.parse(result.tags) : result.tags
  };
  return c.json(agent);
});
agentRoutes.post("/", async (c) => {
  const body = await c.req.json();
  const id = `agent-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO agents (id, name, display_name, project_id, status, current_task, session_key, spawned_at, last_heartbeat_at, spawned_by, completed_tasks, total_tasks, avatar_seed, tags, memory_usage, cpu_usage)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    body.name,
    body.name,
    body.project_id,
    "spawning",
    body.task,
    `agent:main:sub:${crypto.randomUUID().slice(0, 6)}`,
    now,
    now,
    "user",
    0,
    1,
    crypto.randomUUID().slice(0, 8),
    JSON.stringify([]),
    0,
    0
  ).run();
  const agent = await c.env.DB.prepare("SELECT * FROM agents WHERE id = ?").bind(id).first();
  return c.json({ ...agent, tags: [] }, 201);
});
agentRoutes.post("/:id/signal", async (c) => {
  const id = c.req.param("id");
  const { signal } = await c.req.json();
  const statusMap = {
    pause: "blocked",
    resume: "working",
    stop: "terminated"
  };
  const newStatus = statusMap[signal];
  if (!newStatus) return c.json({ error: "Invalid signal" }, 400);
  await c.env.DB.prepare("UPDATE agents SET status = ? WHERE id = ?").bind(newStatus, id).run();
  return c.json({ success: true });
});
agentRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  await c.env.DB.prepare("UPDATE agents SET status = ? WHERE id = ?").bind("terminated", id).run();
  return c.json({ success: true });
});

// src/routes/conversations.ts
var conversationRoutes = new Hono2();
conversationRoutes.get("/", async (c) => {
  const agentId = c.req.query("agentId");
  let sql = "SELECT * FROM conversations WHERE 1=1";
  const params = [];
  if (agentId) {
    sql += " AND agent_id = ?";
    params.push(agentId);
  }
  sql += " ORDER BY last_message_at DESC";
  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  const conversations = (results || []).map((c2) => ({
    ...c2,
    is_archived: Boolean(c2.is_archived),
    tags: typeof c2.tags === "string" ? JSON.parse(c2.tags) : c2.tags
  }));
  return c.json(conversations);
});
conversationRoutes.get("/search", async (c) => {
  const query = c.req.query("query") || "";
  const agentId = c.req.query("agentId");
  let sql = `SELECT m.* FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE m.content LIKE ?`;
  const params = [`%${query}%`];
  if (agentId) {
    sql += " AND c.agent_id = ?";
    params.push(agentId);
  }
  sql += " ORDER BY m.timestamp DESC LIMIT 100";
  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  const messages = (results || []).map((m) => ({
    ...m,
    metadata: typeof m.metadata === "string" ? JSON.parse(m.metadata) : m.metadata
  }));
  return c.json(messages);
});
conversationRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const limit = parseInt(c.req.query("limit") || "50");
  const conversation = await c.env.DB.prepare(
    "SELECT * FROM conversations WHERE id = ?"
  ).bind(id).first();
  if (!conversation) return c.json({ error: "Not found" }, 404);
  const { results: messages } = await c.env.DB.prepare(
    "SELECT * FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC LIMIT ?"
  ).bind(id, limit).all();
  return c.json({
    conversation: {
      ...conversation,
      is_archived: Boolean(conversation.is_archived),
      tags: typeof conversation.tags === "string" ? JSON.parse(conversation.tags) : conversation.tags
    },
    messages: (messages || []).map((m) => ({
      ...m,
      metadata: typeof m.metadata === "string" ? JSON.parse(m.metadata) : m.metadata
    }))
  });
});
conversationRoutes.post("/", async (c) => {
  const { agent_id, project_id, title } = await c.req.json();
  const id = `conv-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const agentId = agent_id || "agent-001";
  const projId = project_id || "proj-001";
  await c.env.DB.prepare("PRAGMA foreign_keys = OFF").run();
  await c.env.DB.prepare(
    "INSERT INTO conversations (id, agent_id, project_id, started_at, last_message_at, message_count, is_archived, tags, title) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)"
  ).bind(id, agentId, projId, now, now, "[]", title || null).run();
  await c.env.DB.prepare("PRAGMA foreign_keys = ON").run();
  return c.json({
    id,
    agent_id: agentId,
    project_id: projId,
    started_at: now,
    last_message_at: now,
    message_count: 0,
    is_archived: false,
    tags: [],
    title: title || null
  }, 201);
});
conversationRoutes.post("/:id/messages", async (c) => {
  const conversationId = c.req.param("id");
  const { role, content } = await c.req.json();
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, conversationId, role, content, now, "{}").run();
  await c.env.DB.prepare(
    "UPDATE conversations SET last_message_at = ?, message_count = message_count + 1 WHERE id = ?"
  ).bind(now, conversationId).run();
  return c.json({ id, conversation_id: conversationId, role, content, timestamp: now, metadata: {} }, 201);
});

// src/routes/activities.ts
var activityRoutes = new Hono2();
activityRoutes.get("/", async (c) => {
  const projectId = c.req.query("projectId");
  const agentId = c.req.query("agentId");
  const activityType = c.req.query("type");
  const limit = parseInt(c.req.query("limit") || "50");
  let sql = "SELECT * FROM activities WHERE 1=1";
  const params = [];
  if (projectId) {
    sql += " AND project_id = ?";
    params.push(projectId);
  }
  if (agentId) {
    sql += " AND agent_id = ?";
    params.push(agentId);
  }
  if (activityType) {
    sql += " AND activity_type = ?";
    params.push(activityType);
  }
  sql += " ORDER BY timestamp DESC LIMIT ?";
  params.push(limit);
  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  const countResult = await c.env.DB.prepare("SELECT COUNT(*) as total FROM activities").first();
  const activities = (results || []).map((a) => ({
    ...a,
    metadata: typeof a.metadata === "string" ? JSON.parse(a.metadata) : a.metadata,
    is_read: Boolean(a.is_read),
    requires_action: Boolean(a.requires_action),
    action_taken: Boolean(a.action_taken)
  }));
  return c.json({ activities, total: countResult?.total || 0 });
});
activityRoutes.get("/recent", async (c) => {
  const minutes = parseInt(c.req.query("minutes") || "60");
  const since = new Date(Date.now() - minutes * 60 * 1e3).toISOString();
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM activities WHERE timestamp > ? ORDER BY timestamp DESC"
  ).bind(since).all();
  const activities = (results || []).map((a) => ({
    ...a,
    metadata: typeof a.metadata === "string" ? JSON.parse(a.metadata) : a.metadata,
    is_read: Boolean(a.is_read),
    requires_action: Boolean(a.requires_action),
    action_taken: Boolean(a.action_taken)
  }));
  return c.json(activities);
});

// src/routes/approvals.ts
var approvalRoutes = new Hono2();
approvalRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM pending_approvals WHERE status = 'pending' ORDER BY requested_at ASC"
  ).all();
  const approvals = (results || []).map((a) => ({
    ...a,
    metadata: typeof a.metadata === "string" ? JSON.parse(a.metadata) : a.metadata
  }));
  return c.json({ approvals, count: approvals.length });
});
approvalRoutes.post("/:id/approve", async (c) => {
  const id = c.req.param("id");
  const { approved_by, notes } = await c.req.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "UPDATE pending_approvals SET status = 'approved', responded_at = ?, responded_by = ?, response_reason = ? WHERE id = ?"
  ).bind(now, approved_by, notes || null, id).run();
  const approval = await c.env.DB.prepare("SELECT * FROM pending_approvals WHERE id = ?").bind(id).first();
  return c.json({
    ...approval,
    metadata: typeof approval?.metadata === "string" ? JSON.parse(approval.metadata) : approval?.metadata
  });
});
approvalRoutes.post("/:id/reject", async (c) => {
  const id = c.req.param("id");
  const { rejected_by, reason } = await c.req.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "UPDATE pending_approvals SET status = 'rejected', responded_at = ?, responded_by = ?, response_reason = ? WHERE id = ?"
  ).bind(now, rejected_by, reason || null, id).run();
  const approval = await c.env.DB.prepare("SELECT * FROM pending_approvals WHERE id = ?").bind(id).first();
  return c.json({
    ...approval,
    metadata: typeof approval?.metadata === "string" ? JSON.parse(approval.metadata) : approval?.metadata
  });
});

// src/routes/system.ts
var systemRoutes = new Hono2();
systemRoutes.get("/status", async (c) => {
  const activeAgents = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM agents WHERE status IN ('spawning', 'working', 'blocked')"
  ).first();
  const totalProjects = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM projects"
  ).first();
  const pendingApprovals = await c.env.DB.prepare(
    "SELECT COUNT(*) as count FROM pending_approvals WHERE status = 'pending'"
  ).first();
  return c.json({
    version: "0.1.0",
    uptime_seconds: 0,
    active_agents: activeAgents?.count || 0,
    total_projects: totalProjects?.count || 0,
    pending_approvals: pendingApprovals?.count || 0,
    memory_usage_mb: 128,
    cpu_usage_percent: 5.5
  });
});

// src/routes/chat.ts
var chatRoutes = new Hono2();
var DISCORD_API = "https://discord.com/api/v10";
async function sendToDiscord(botToken, channelId, message) {
  const sendRes = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bot ${botToken}`
    },
    body: JSON.stringify({ content: message })
  });
  if (!sendRes.ok) {
    const err = await sendRes.text();
    throw new Error(`Discord send failed: ${err}`);
  }
  return await sendRes.json();
}
__name(sendToDiscord, "sendToDiscord");
async function storeMessage(db, conversationId, role, content, discordMsgId) {
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await db.prepare(
    "INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, conversationId, role, content, now, JSON.stringify({ discord_message_id: discordMsgId || null })).run();
  await db.prepare(
    "UPDATE conversations SET last_message_at = ?, message_count = message_count + 1 WHERE id = ?"
  ).bind(now, conversationId).run();
  return { id, conversation_id: conversationId, role, content, timestamp: now, metadata: { discord_message_id: discordMsgId } };
}
__name(storeMessage, "storeMessage");
async function autoTitle(db, conversationId, message) {
  const conv = await db.prepare("SELECT title, message_count FROM conversations WHERE id = ?").bind(conversationId).first();
  if (conv && !conv.title && conv.message_count <= 1) {
    const title = message.length > 60 ? message.slice(0, 57) + "..." : message;
    await db.prepare("UPDATE conversations SET title = ? WHERE id = ?").bind(title, conversationId).run();
  }
}
__name(autoTitle, "autoTitle");
chatRoutes.post("/send", async (c) => {
  const { conversation_id, message } = await c.req.json();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  if (!botToken || !channelId) {
    return c.json({ error: "Discord credentials not configured" }, 500);
  }
  const targetBotId = c.env.DISCORD_BOT_ID;
  const conv = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(conversation_id).first();
  if (!conv) return c.json({ error: "Conversation not found" }, 404);
  await storeMessage(c.env.DB, conversation_id, "user", message);
  await autoTitle(c.env.DB, conversation_id, message);
  let sentMsg;
  try {
    sentMsg = await sendToDiscord(botToken, channelId, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Discord send failed" }, 500);
  }
  let botReply = "";
  const maxAttempts = 30;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1e3));
    const pollRes = await fetch(
      `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
      {
        headers: { "Authorization": `Bot ${botToken}` }
      }
    );
    if (!pollRes.ok) continue;
    const msgs = await pollRes.json();
    const reply = msgs.find((m) => m.author.id === targetBotId && m.content.length > 0);
    if (reply) {
      botReply = reply.content;
      break;
    }
  }
  if (!botReply) {
    return c.json({ error: "No bot response received within timeout" }, 504);
  }
  const stored = await storeMessage(c.env.DB, conversation_id, "assistant", botReply);
  return c.json(stored);
});
chatRoutes.post("/stream", async (c) => {
  const { conversation_id, message } = await c.req.json();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  if (!botToken || !channelId) {
    return c.json({ error: "Discord credentials not configured" }, 500);
  }
  const targetBotId = c.env.DISCORD_BOT_ID;
  const conv = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(conversation_id).first();
  if (!conv) return c.json({ error: "Conversation not found" }, 404);
  await storeMessage(c.env.DB, conversation_id, "user", message);
  await autoTitle(c.env.DB, conversation_id, message);
  let sentMsg;
  try {
    sentMsg = await sendToDiscord(botToken, channelId, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Discord send failed" }, 500);
  }
  const db = c.env.DB;
  const convId = conversation_id;
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      let lastContent = "";
      function sendEvent(event, data) {
        controller.enqueue(encoder.encode(`event: ${event}
data: ${JSON.stringify(data)}

`));
      }
      __name(sendEvent, "sendEvent");
      sendEvent("message_start", { conversation_id: convId });
      let found = false;
      const maxAttempts = 30;
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 1e3));
        try {
          const pollRes = await fetch(
            `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
            {
              headers: { "Authorization": `Bot ${botToken}` }
            }
          );
          if (!pollRes.ok) continue;
          const msgs = await pollRes.json();
          const reply = msgs.find((m) => m.author.id === targetBotId && m.content.length > 0);
          if (reply && reply.content !== lastContent) {
            const newPart = reply.content.slice(lastContent.length);
            if (newPart) {
              sendEvent("content_delta", { text: newPart });
            }
            lastContent = reply.content;
            if (i > 0) {
              const prevLength = lastContent.length;
              await new Promise((r) => setTimeout(r, 1500));
              const checkRes = await fetch(
                `${DISCORD_API}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
                {
                  headers: { "Authorization": `Bot ${botToken}` }
                }
              );
              if (checkRes.ok) {
                const checkMsgs = await checkRes.json();
                const checkReply = checkMsgs.find((m) => m.author.id === targetBotId && m.content.length > 0);
                if (checkReply && checkReply.content.length > prevLength) {
                  const extraPart = checkReply.content.slice(prevLength);
                  sendEvent("content_delta", { text: extraPart });
                  lastContent = checkReply.content;
                }
              }
              found = true;
              break;
            }
          }
        } catch {
        }
      }
      if (lastContent) {
        await storeMessage(db, convId, "assistant", lastContent);
      }
      if (!found && !lastContent) {
        sendEvent("error", { message: "No bot response received" });
      }
      sendEvent("message_stop", { conversation_id: convId });
      controller.close();
    }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": c.req.header("Origin") || "*",
      "Access-Control-Allow-Credentials": "true"
    }
  });
});
chatRoutes.get("/discord-messages", async (c) => {
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  const limit = parseInt(c.req.query("limit") || "50");
  if (!botToken || !channelId) {
    return c.json({ error: "Discord credentials not configured" }, 500);
  }
  const targetBotId = c.env.DISCORD_BOT_ID;
  const res = await fetch(
    `${DISCORD_API}/channels/${channelId}/messages?limit=${limit}`,
    {
      headers: { "Authorization": `Bot ${botToken}` }
    }
  );
  if (!res.ok) {
    const err = await res.text();
    return c.json({ error: `Discord API error: ${err}` }, 500);
  }
  const messages = await res.json();
  const formatted = messages.reverse().map((m) => ({
    id: m.id,
    role: m.author.id === targetBotId ? "assistant" : "user",
    content: m.content,
    timestamp: m.timestamp,
    author: m.author.username,
    is_bot: m.author.id === targetBotId
  }));
  return c.json(formatted);
});

// src/routes/tasks.ts
var taskRoutes = new Hono2();
var DISCORD_API2 = "https://discord.com/api/v10";
async function askDiscordBot(botToken, channelId, prompt, timeoutMs = 3e4) {
  const sendRes = await fetch(`${DISCORD_API2}/channels/${channelId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bot ${botToken}`
    },
    body: JSON.stringify({ content: prompt })
  });
  if (!sendRes.ok) throw new Error("Failed to send to Discord");
  const sentMsg = await sendRes.json();
  const maxAttempts = Math.ceil(timeoutMs / 1e3);
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1e3));
    const pollRes = await fetch(
      `${DISCORD_API2}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
      { headers: { "Authorization": `Bot ${botToken}` } }
    );
    if (!pollRes.ok) continue;
    const msgs = await pollRes.json();
    const reply = msgs.find((m) => m.author.bot && m.content.length > 0);
    if (reply) {
      await new Promise((r) => setTimeout(r, 1500));
      const checkRes = await fetch(
        `${DISCORD_API2}/channels/${channelId}/messages?after=${sentMsg.id}&limit=5`,
        { headers: { "Authorization": `Bot ${botToken}` } }
      );
      if (checkRes.ok) {
        const checkMsgs = await checkRes.json();
        const finalReply = checkMsgs.find((m) => m.author.bot && m.content.length > 0);
        return finalReply?.content || reply.content;
      }
      return reply.content;
    }
  }
  throw new Error("No bot response received");
}
__name(askDiscordBot, "askDiscordBot");
taskRoutes.post("/", async (c) => {
  const { description, project_id } = await c.req.json();
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  if (!botToken || !channelId) {
    return c.json({ error: "Discord credentials not configured" }, 500);
  }
  const taskId = `task-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const projId = project_id || "general";
  const planPrompt = `Plan this task into concrete steps. Respond ONLY with valid JSON:
{"summary":"Brief summary","steps":[{"title":"Step title","description":"What to do"}]}

Task: ${description}`;
  let plan;
  try {
    const botReply = await askDiscordBot(botToken, channelId, planPrompt, 45e3);
    const cleaned = botReply.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    plan = JSON.parse(cleaned);
  } catch {
    plan = {
      summary: description,
      steps: [{ title: "Complete task", description }]
    };
  }
  await c.env.DB.prepare(
    "INSERT INTO tasks (id, description, project_id, status, plan_summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(taskId, description, projId, "planned", plan.summary, now, now).run();
  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i];
    const stepId = `step-${crypto.randomUUID().slice(0, 8)}`;
    await c.env.DB.prepare(
      "INSERT INTO task_steps (id, task_id, step_number, title, description, status) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(stepId, taskId, i + 1, step.title, step.description, "pending").run();
  }
  const task = await getTaskWithSteps(c.env.DB, taskId);
  return c.json(task, 201);
});
taskRoutes.post("/:id/execute", async (c) => {
  const taskId = c.req.param("id");
  const botToken = c.env.DISCORD_BOT_TOKEN;
  const channelId = c.env.DISCORD_CHANNEL_ID;
  if (!botToken || !channelId) {
    return c.json({ error: "Discord credentials not configured" }, 500);
  }
  const task = await c.env.DB.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first();
  if (!task) return c.json({ error: "Task not found" }, 404);
  const nextStep = await c.env.DB.prepare(
    "SELECT * FROM task_steps WHERE task_id = ? AND status = ? ORDER BY step_number ASC LIMIT 1"
  ).bind(taskId, "pending").first();
  if (!nextStep) return c.json({ error: "No pending steps remaining" }, 400);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "UPDATE task_steps SET status = ?, started_at = ? WHERE id = ?"
  ).bind("running", now, nextStep.id).run();
  await c.env.DB.prepare(
    "UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?"
  ).bind("executing", now, taskId).run();
  try {
    const stepPrompt = `Execute this step for task "${task.description}":
Step ${nextStep.step_number}: ${nextStep.title}
${nextStep.description}

Provide a clear, actionable result.`;
    const output = await askDiscordBot(botToken, channelId, stepPrompt, 45e3);
    const completedAt = (/* @__PURE__ */ new Date()).toISOString();
    await c.env.DB.prepare(
      "UPDATE task_steps SET status = ?, output = ?, completed_at = ? WHERE id = ?"
    ).bind("completed", output, completedAt, nextStep.id).run();
    const remaining = await c.env.DB.prepare(
      "SELECT COUNT(*) as count FROM task_steps WHERE task_id = ? AND status = ?"
    ).bind(taskId, "pending").first();
    if (remaining && remaining.count === 0) {
      await c.env.DB.prepare(
        "UPDATE tasks SET status = ?, updated_at = ?, completed_at = ? WHERE id = ?"
      ).bind("completed", completedAt, completedAt, taskId).run();
    } else {
      await c.env.DB.prepare(
        "UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?"
      ).bind("planned", completedAt, taskId).run();
    }
    return c.json({
      step_id: nextStep.id,
      step_number: nextStep.step_number,
      title: nextStep.title,
      status: "completed",
      output
    });
  } catch {
    await c.env.DB.prepare(
      "UPDATE task_steps SET status = ? WHERE id = ?"
    ).bind("failed", nextStep.id).run();
    return c.json({ error: "Step execution failed \u2014 bot did not respond" }, 500);
  }
});
taskRoutes.get("/", async (c) => {
  const projectId = c.req.query("projectId");
  let sql = "SELECT * FROM tasks WHERE 1=1";
  const params = [];
  if (projectId) {
    sql += " AND project_id = ?";
    params.push(projectId);
  }
  sql += " ORDER BY created_at DESC";
  const { results } = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json(results || []);
});
taskRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const task = await getTaskWithSteps(c.env.DB, id);
  if (!task) return c.json({ error: "Task not found" }, 404);
  return c.json(task);
});
async function getTaskWithSteps(db, taskId) {
  const task = await db.prepare("SELECT * FROM tasks WHERE id = ?").bind(taskId).first();
  if (!task) return null;
  const { results: steps } = await db.prepare(
    "SELECT * FROM task_steps WHERE task_id = ? ORDER BY step_number ASC"
  ).bind(taskId).all();
  return { ...task, steps: steps || [] };
}
__name(getTaskWithSteps, "getTaskWithSteps");

// src/routes/memories.ts
var memoryRoutes = new Hono2();
memoryRoutes.get("/:id/memories", async (c) => {
  const agentId = c.req.param("id");
  const { results } = await c.env.DB.prepare(
    "SELECT * FROM agent_memories WHERE agent_id = ? ORDER BY updated_at DESC"
  ).bind(agentId).all();
  return c.json(results || []);
});
memoryRoutes.put("/:id/memories/:key", async (c) => {
  const agentId = c.req.param("id");
  const key = c.req.param("key");
  const { content } = await c.req.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = await c.env.DB.prepare(
    "SELECT id FROM agent_memories WHERE agent_id = ? AND key = ?"
  ).bind(agentId, key).first();
  if (existing) {
    await c.env.DB.prepare(
      "UPDATE agent_memories SET content = ?, updated_at = ? WHERE agent_id = ? AND key = ?"
    ).bind(content, now, agentId, key).run();
    return c.json({ id: existing.id, agent_id: agentId, key, content, updated_at: now });
  } else {
    const id = `mem-${crypto.randomUUID().slice(0, 8)}`;
    await c.env.DB.prepare(
      "INSERT INTO agent_memories (id, agent_id, key, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(id, agentId, key, content, now, now).run();
    return c.json({ id, agent_id: agentId, key, content, created_at: now, updated_at: now }, 201);
  }
});
memoryRoutes.delete("/:id/memories/:key", async (c) => {
  const agentId = c.req.param("id");
  const key = c.req.param("key");
  const result = await c.env.DB.prepare(
    "DELETE FROM agent_memories WHERE agent_id = ? AND key = ?"
  ).bind(agentId, key).run();
  if (result.meta.changes === 0) {
    return c.json({ error: "Memory not found" }, 404);
  }
  return c.json({ success: true });
});

// node_modules/hono/dist/helper/factory/index.js
var createMiddleware = /* @__PURE__ */ __name((middleware) => middleware, "createMiddleware");

// src/middleware/auth.ts
async function hmacSign(payload, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const body = btoa(JSON.stringify(payload)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const data = `${header}.${body}`;
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${data}.${sigB64}`;
}
__name(hmacSign, "hmacSign");
async function hmacVerify(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const data = `${parts[0]}.${parts[1]}`;
    const sigB64 = parts[2].replace(/-/g, "+").replace(/_/g, "/");
    const padded = sigB64 + "=".repeat((4 - sigB64.length % 4) % 4);
    const sigBytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(data));
    if (!valid) return null;
    const payloadB64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payloadPadded = payloadB64 + "=".repeat((4 - payloadB64.length % 4) % 4);
    const payload = JSON.parse(atob(payloadPadded));
    if (payload.exp && Date.now() / 1e3 > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
__name(hmacVerify, "hmacVerify");
var authMiddleware = createMiddleware(async (c, next) => {
  const path = c.req.path;
  const method = c.req.method;
  if (method === "OPTIONS") return next();
  if (path === "/api/auth/login") return next();
  if (path === "/api/auth/discord/callback") return next();
  if (path === "/api/health") return next();
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  const token = authHeader.slice(7);
  const payload = await hmacVerify(token, c.env.AUTH_JWT_SECRET);
  if (!payload) {
    return c.json({ error: "Invalid or expired token" }, 401);
  }
  return next();
});

// src/routes/auth.ts
var authRoutes = new Hono2();
authRoutes.post("/login", async (c) => {
  const { passphrase } = await c.req.json();
  if (!passphrase) {
    return c.json({ error: "Passphrase required" }, 400);
  }
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(passphrase));
  const hashHex = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hashHex !== c.env.AUTH_SECRET_HASH) {
    return c.json({ error: "Invalid passphrase" }, 401);
  }
  const now = Math.floor(Date.now() / 1e3);
  const token = await hmacSign(
    { iat: now, exp: now + 86400 },
    c.env.AUTH_JWT_SECRET
  );
  return c.json({ token });
});
authRoutes.post("/verify", async (c) => {
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ valid: false }, 401);
  }
  const token = authHeader.slice(7);
  const payload = await hmacVerify(token, c.env.AUTH_JWT_SECRET);
  if (!payload) {
    return c.json({ valid: false }, 401);
  }
  return c.json({ valid: true });
});

// src/routes/settings.ts
var settingsRoutes = new Hono2();
settingsRoutes.get("/", async (c) => {
  const rows = await c.env.DB.prepare("SELECT key, value FROM settings").all();
  const settings = {};
  for (const row of rows.results || []) {
    try {
      settings[row.key] = JSON.parse(row.value);
    } catch {
      settings[row.key] = row.value;
    }
  }
  return c.json(settings);
});
settingsRoutes.put("/:key", async (c) => {
  const key = c.req.param("key");
  const body = await c.req.json();
  const value = typeof body.value === "string" ? body.value : JSON.stringify(body.value);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).bind(key, value, now).run();
  return c.json({ key, value: body.value, updated_at: now });
});
settingsRoutes.delete("/:key", async (c) => {
  const key = c.req.param("key");
  await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(key).run();
  return c.json({ deleted: true });
});

// src/routes/discord-oauth.ts
var discordOAuthRoutes = new Hono2();
var DISCORD_API3 = "https://discord.com/api/v10";
var DISCORD_OAUTH = "https://discord.com/api/oauth2";
discordOAuthRoutes.get("/authorize", async (c) => {
  const clientId = c.env.DISCORD_CLIENT_ID;
  if (!clientId) {
    return c.json({ error: "DISCORD_CLIENT_ID not configured" }, 500);
  }
  const requestUrl = new URL(c.req.url);
  const redirectUri = `${requestUrl.origin}/api/auth/discord/callback`;
  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify",
    state
  });
  return c.json({
    url: `${DISCORD_OAUTH}/authorize?${params}`,
    state
  });
});
discordOAuthRoutes.get("/callback", async (c) => {
  const code = c.req.query("code");
  if (!code) {
    return c.text("Missing authorization code", 400);
  }
  const clientId = c.env.DISCORD_CLIENT_ID;
  const clientSecret = c.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return c.text("OAuth not configured", 500);
  }
  const requestUrl = new URL(c.req.url);
  const redirectUri = `${requestUrl.origin}/api/auth/discord/callback`;
  const isLocal = requestUrl.hostname === "localhost";
  const tokenRes = await fetch(`${DISCORD_API3}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri
    })
  });
  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    return c.text(`Token exchange failed: ${err}`, 500);
  }
  const tokenData = await tokenRes.json();
  const userRes = await fetch(`${DISCORD_API3}/users/@me`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` }
  });
  if (!userRes.ok) {
    return c.text("Failed to fetch Discord user profile", 500);
  }
  const user = await userRes.json();
  const discordUser = {
    id: user.id,
    username: user.username,
    avatar: user.avatar,
    global_name: user.global_name
  };
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).bind("discord_user", JSON.stringify(discordUser), now).run();
  const frontendBase = isLocal ? "http://localhost:5173" : "https://avery-keller.net";
  return c.redirect(`${frontendBase}/settings?discord=connected`);
});
discordOAuthRoutes.post("/disconnect", async (c) => {
  await c.env.DB.prepare("DELETE FROM settings WHERE key = ?").bind("discord_user").run();
  return c.json({ disconnected: true });
});

// src/routes/telegram.ts
var telegramRoutes = new Hono2();
var TELEGRAM_API = "https://api.telegram.org";
async function sendToTelegram(botToken, chatId, message) {
  const res = await fetch(`${TELEGRAM_API}/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: message })
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Telegram send failed: ${err}`);
  }
  const data = await res.json();
  if (!data.ok) throw new Error("Telegram API returned not ok");
  return data.result;
}
__name(sendToTelegram, "sendToTelegram");
async function storeMessage2(db, conversationId, role, content, telegramMsgId) {
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await db.prepare(
    "INSERT INTO messages (id, conversation_id, role, content, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, conversationId, role, content, now, JSON.stringify({ telegram_message_id: telegramMsgId || null })).run();
  await db.prepare(
    "UPDATE conversations SET last_message_at = ?, message_count = message_count + 1 WHERE id = ?"
  ).bind(now, conversationId).run();
  return { id, conversation_id: conversationId, role, content, timestamp: now, metadata: { telegram_message_id: telegramMsgId } };
}
__name(storeMessage2, "storeMessage");
async function autoTitle2(db, conversationId, message) {
  const conv = await db.prepare("SELECT title, message_count FROM conversations WHERE id = ?").bind(conversationId).first();
  if (conv && !conv.title && conv.message_count <= 1) {
    const title = message.length > 60 ? message.slice(0, 57) + "..." : message;
    await db.prepare("UPDATE conversations SET title = ? WHERE id = ?").bind(title, conversationId).run();
  }
}
__name(autoTitle2, "autoTitle");
async function pollForReply(botToken, chatId, afterMessageId, timeoutSeconds) {
  let offset = 0;
  for (let i = 0; i < timeoutSeconds; i++) {
    await new Promise((r) => setTimeout(r, 1e3));
    const res = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offset, limit: 10, timeout: 0 })
    });
    if (!res.ok) continue;
    const data = await res.json();
    if (!data.ok || !data.result.length) continue;
    for (const update of data.result) {
      offset = update.update_id + 1;
      if (update.message && String(update.message.chat.id) === chatId && update.message.message_id > afterMessageId && update.message.from?.is_bot && update.message.text) {
        await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offset })
        });
        return update.message.text;
      }
    }
  }
  return null;
}
__name(pollForReply, "pollForReply");
telegramRoutes.post("/send", async (c) => {
  const { conversation_id, message } = await c.req.json();
  const botToken = c.env.TELEGRAM_BOT_TOKEN;
  const chatId = c.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    return c.json({ error: "Telegram credentials not configured" }, 500);
  }
  const conv = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(conversation_id).first();
  if (!conv) return c.json({ error: "Conversation not found" }, 404);
  await storeMessage2(c.env.DB, conversation_id, "user", message);
  await autoTitle2(c.env.DB, conversation_id, message);
  let sentMsg;
  try {
    sentMsg = await sendToTelegram(c.env.TELEGRAM_BOT_TOKEN, c.env.TELEGRAM_CHAT_ID, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Telegram send failed" }, 500);
  }
  const botReply = await pollForReply(botToken, chatId, sentMsg.message_id, 30);
  if (!botReply) {
    return c.json({ error: "No bot response received within timeout" }, 504);
  }
  const stored = await storeMessage2(c.env.DB, conversation_id, "assistant", botReply);
  return c.json(stored);
});
telegramRoutes.post("/stream", async (c) => {
  const { conversation_id, message } = await c.req.json();
  const botToken = c.env.TELEGRAM_BOT_TOKEN;
  const chatId = c.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    return c.json({ error: "Telegram credentials not configured" }, 500);
  }
  const conv = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(conversation_id).first();
  if (!conv) return c.json({ error: "Conversation not found" }, 404);
  await storeMessage2(c.env.DB, conversation_id, "user", message);
  await autoTitle2(c.env.DB, conversation_id, message);
  let sentMsg;
  try {
    sentMsg = await sendToTelegram(c.env.TELEGRAM_BOT_TOKEN, c.env.TELEGRAM_CHAT_ID, message);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Telegram send failed" }, 500);
  }
  const db = c.env.DB;
  const convId = conversation_id;
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      let lastContent = "";
      let offset = 0;
      function sendEvent(event, data) {
        controller.enqueue(encoder.encode(`event: ${event}
data: ${JSON.stringify(data)}

`));
      }
      __name(sendEvent, "sendEvent");
      sendEvent("message_start", { conversation_id: convId });
      let found = false;
      const maxAttempts = 30;
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 1e3));
        try {
          const pollRes = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ offset, limit: 10, timeout: 0 })
          });
          if (!pollRes.ok) continue;
          const data = await pollRes.json();
          if (!data.ok || !data.result.length) continue;
          for (const update of data.result) {
            offset = update.update_id + 1;
            const msg = update.message || update.edited_message;
            if (msg && String(msg.chat.id) === chatId && msg.message_id > sentMsg.message_id && msg.from?.is_bot && msg.text) {
              const newContent = msg.text;
              if (newContent !== lastContent) {
                const newPart = newContent.slice(lastContent.length);
                if (newPart) {
                  sendEvent("content_delta", { text: newPart });
                }
                lastContent = newContent;
              }
            }
          }
          if (lastContent && i > 0) {
            await new Promise((r) => setTimeout(r, 1500));
            const checkRes = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ offset, limit: 10, timeout: 0 })
            });
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              if (checkData.ok) {
                for (const update of checkData.result) {
                  offset = update.update_id + 1;
                  const msg = update.message || update.edited_message;
                  if (msg && String(msg.chat.id) === chatId && msg.message_id > sentMsg.message_id && msg.from?.is_bot && msg.text && msg.text.length > lastContent.length) {
                    const extraPart = msg.text.slice(lastContent.length);
                    sendEvent("content_delta", { text: extraPart });
                    lastContent = msg.text;
                  }
                }
              }
            }
            found = true;
            break;
          }
        } catch {
        }
      }
      if (lastContent) {
        await storeMessage2(db, convId, "assistant", lastContent);
      }
      if (!found && !lastContent) {
        sendEvent("error", { message: "No bot response received" });
      }
      sendEvent("message_stop", { conversation_id: convId });
      controller.close();
    }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": c.req.header("Origin") || "*",
      "Access-Control-Allow-Credentials": "true"
    }
  });
});
telegramRoutes.get("/messages", async (c) => {
  const botToken = c.env.TELEGRAM_BOT_TOKEN;
  const chatId = c.env.TELEGRAM_CHAT_ID;
  const limit = parseInt(c.req.query("limit") || "50");
  if (!botToken || !chatId) {
    return c.json({ error: "Telegram credentials not configured" }, 500);
  }
  const res = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ limit, timeout: 0, allowed_updates: ["message", "edited_message"] })
  });
  if (!res.ok) {
    const err = await res.text();
    return c.json({ error: `Telegram API error: ${err}` }, 500);
  }
  const data = await res.json();
  if (!data.ok) {
    return c.json({ error: "Telegram API returned not ok" }, 500);
  }
  const formatted = data.result.filter((u) => u.message && String(u.message.chat.id) === chatId && u.message.text).map((u) => {
    const msg = u.message;
    const isBot = msg.from?.is_bot || false;
    return {
      id: String(msg.message_id),
      role: isBot ? "assistant" : "user",
      content: msg.text,
      timestamp: new Date(msg.date * 1e3).toISOString(),
      author: msg.from?.first_name || msg.from?.username || (isBot ? "Nova" : "You"),
      is_bot: isBot
    };
  });
  return c.json(formatted);
});
telegramRoutes.post("/poll-reply", async (c) => {
  const { conversation_id, after_message_id, user_message } = await c.req.json();
  const botToken = c.env.TELEGRAM_BOT_TOKEN;
  const chatId = c.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    return c.json({ error: "Telegram credentials not configured" }, 500);
  }
  const conv = await c.env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(conversation_id).first();
  if (!conv) return c.json({ error: "Conversation not found" }, 404);
  if (user_message) {
    await storeMessage2(c.env.DB, conversation_id, "user", user_message, after_message_id);
    await autoTitle2(c.env.DB, conversation_id, user_message);
  }
  const db = c.env.DB;
  const convId = conversation_id;
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      let lastContent = "";
      let offset = 0;
      function sendEvent(event, data) {
        controller.enqueue(encoder.encode(`event: ${event}
data: ${JSON.stringify(data)}

`));
      }
      __name(sendEvent, "sendEvent");
      sendEvent("message_start", { conversation_id: convId });
      let found = false;
      const maxAttempts = 30;
      for (let i = 0; i < maxAttempts; i++) {
        await new Promise((r) => setTimeout(r, 1e3));
        try {
          const pollRes = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ offset, limit: 10, timeout: 0 })
          });
          if (!pollRes.ok) continue;
          const data = await pollRes.json();
          if (!data.ok || !data.result.length) continue;
          for (const update of data.result) {
            offset = update.update_id + 1;
            const msg = update.message || update.edited_message;
            if (msg && String(msg.chat.id) === chatId && msg.message_id > after_message_id && msg.from?.is_bot && msg.text) {
              const newContent = msg.text;
              if (newContent !== lastContent) {
                const newPart = newContent.slice(lastContent.length);
                if (newPart) {
                  sendEvent("content_delta", { text: newPart });
                }
                lastContent = newContent;
              }
            }
          }
          if (lastContent && i > 0) {
            await new Promise((r) => setTimeout(r, 1500));
            const checkRes = await fetch(`${TELEGRAM_API}/bot${botToken}/getUpdates`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ offset, limit: 10, timeout: 0 })
            });
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              if (checkData.ok) {
                for (const update of checkData.result) {
                  offset = update.update_id + 1;
                  const msg = update.message || update.edited_message;
                  if (msg && String(msg.chat.id) === chatId && msg.message_id > after_message_id && msg.from?.is_bot && msg.text && msg.text.length > lastContent.length) {
                    sendEvent("content_delta", { text: msg.text.slice(lastContent.length) });
                    lastContent = msg.text;
                  }
                }
              }
            }
            found = true;
            break;
          }
        } catch {
        }
      }
      if (lastContent) {
        await storeMessage2(db, convId, "assistant", lastContent);
      }
      if (!found && !lastContent) {
        sendEvent("error", { message: "No bot response received" });
      }
      sendEvent("message_stop", { conversation_id: convId });
      controller.close();
    }
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": c.req.header("Origin") || "*",
      "Access-Control-Allow-Credentials": "true"
    }
  });
});

// src/index.ts
var app = new Hono2();
app.use("/*", cors({
  origin: ["https://avery-keller.net", "http://localhost:5173"],
  allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization"]
}));
app.get("/api/health", (c) => c.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() }));
app.route("/api/auth", authRoutes);
app.route("/api/auth/discord", discordOAuthRoutes);
app.use("/api/*", authMiddleware);
app.route("/api/projects", projectRoutes);
app.route("/api/agents", agentRoutes);
app.route("/api/conversations", conversationRoutes);
app.route("/api/activities", activityRoutes);
app.route("/api/approvals", approvalRoutes);
app.route("/api/system", systemRoutes);
app.route("/api/chat", chatRoutes);
app.route("/api/tasks", taskRoutes);
app.route("/api/agents", memoryRoutes);
app.route("/api/settings", settingsRoutes);
app.route("/api/telegram", telegramRoutes);
var src_default = app;

// node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// .wrangler/tmp/bundle-pygtcp/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default
];
var middleware_insertion_facade_default = src_default;

// node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-pygtcp/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
