#!/usr/bin/env node
import { createRequire as __mflowRequire } from 'node:module'; const require = __mflowRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = Symbol.for("yaml.alias");
    var DOC = Symbol.for("yaml.document");
    var MAP = Symbol.for("yaml.map");
    var PAIR = Symbol.for("yaml.pair");
    var SCALAR = Symbol.for("yaml.scalar");
    var SEQ = Symbol.for("yaml.seq");
    var NODE_TYPE = Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path15) {
      const ctrl = callVisitor(key, node, visitor, path15);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path15, ctrl);
        return visit_(key, ctrl, visitor, path15);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path15 = Object.freeze(path15.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path15);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path15 = Object.freeze(path15.concat(node));
          const ck = visit_("key", node.key, visitor, path15);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path15);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path15) {
      const ctrl = await callVisitor(key, node, visitor, path15);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path15, ctrl);
        return visitAsync_(key, ctrl, visitor, path15);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path15 = Object.freeze(path15.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path15);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path15 = Object.freeze(path15.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path15);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path15);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path15) {
      if (typeof visitor === "function")
        return visitor(key, node, path15);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path15);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path15);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path15);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path15);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path15);
      return void 0;
    }
    function replaceNode(key, path15, node) {
      const parent = path15[path15.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path15, value) {
      let v = value;
      for (let i = path15.length - 1; i >= 0; --i) {
        const k = path15[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path15) => path15 == null || typeof path15 === "object" && !!path15[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path15, value) {
        if (isEmptyPath(path15))
          this.add(value);
        else {
          const [key, ...rest] = path15;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path15) {
        const [key, ...rest] = path15;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path15, keepScalar) {
        const [key, ...rest] = path15;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path15) {
        const [key, ...rest] = path15;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path15, value) {
        const [key, ...rest] = path15;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path15, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path15, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path15) {
        if (Collection.isEmptyPath(path15)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path15) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path15, keepScalar) {
        if (Collection.isEmptyPath(path15))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path15, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path15) {
        if (Collection.isEmptyPath(path15))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path15) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path15, value) {
        if (Collection.isEmptyPath(path15)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path15), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path15, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path15) => {
      let item = cst;
      for (const [field, index] of path15) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path15) => {
      const parent = visit.itemAtPath(cst, path15.slice(0, -1));
      const field = path15[path15.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path15, item, visitor) {
      let ctrl = visitor(item, path15);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path15.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path15);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path15) : ctrl;
    }
    exports.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs14 = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs14, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs14);
              } else {
                Object.assign(it, { key: fs14, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs14 = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs14, sep: [] });
              else if (it.sep)
                this.stack.push(fs14);
              else
                Object.assign(it, { key: fs14, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// node_modules/pngjs/lib/chunkstream.js
var require_chunkstream = __commonJS({
  "node_modules/pngjs/lib/chunkstream.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var ChunkStream = module.exports = function() {
      Stream.call(this);
      this._buffers = [];
      this._buffered = 0;
      this._reads = [];
      this._paused = false;
      this._encoding = "utf8";
      this.writable = true;
    };
    util.inherits(ChunkStream, Stream);
    ChunkStream.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
      process.nextTick(
        function() {
          this._process();
          if (this._paused && this._reads && this._reads.length > 0) {
            this._paused = false;
            this.emit("drain");
          }
        }.bind(this)
      );
    };
    ChunkStream.prototype.write = function(data, encoding) {
      if (!this.writable) {
        this.emit("error", new Error("Stream not writable"));
        return false;
      }
      let dataBuffer;
      if (Buffer.isBuffer(data)) {
        dataBuffer = data;
      } else {
        dataBuffer = Buffer.from(data, encoding || this._encoding);
      }
      this._buffers.push(dataBuffer);
      this._buffered += dataBuffer.length;
      this._process();
      if (this._reads && this._reads.length === 0) {
        this._paused = true;
      }
      return this.writable && !this._paused;
    };
    ChunkStream.prototype.end = function(data, encoding) {
      if (data) {
        this.write(data, encoding);
      }
      this.writable = false;
      if (!this._buffers) {
        return;
      }
      if (this._buffers.length === 0) {
        this._end();
      } else {
        this._buffers.push(null);
        this._process();
      }
    };
    ChunkStream.prototype.destroySoon = ChunkStream.prototype.end;
    ChunkStream.prototype._end = function() {
      if (this._reads.length > 0) {
        this.emit("error", new Error("Unexpected end of input"));
      }
      this.destroy();
    };
    ChunkStream.prototype.destroy = function() {
      if (!this._buffers) {
        return;
      }
      this.writable = false;
      this._reads = null;
      this._buffers = null;
      this.emit("close");
    };
    ChunkStream.prototype._processReadAllowingLess = function(read2) {
      this._reads.shift();
      let smallerBuf = this._buffers[0];
      if (smallerBuf.length > read2.length) {
        this._buffered -= read2.length;
        this._buffers[0] = smallerBuf.slice(read2.length);
        read2.func.call(this, smallerBuf.slice(0, read2.length));
      } else {
        this._buffered -= smallerBuf.length;
        this._buffers.shift();
        read2.func.call(this, smallerBuf);
      }
    };
    ChunkStream.prototype._processRead = function(read2) {
      this._reads.shift();
      let pos = 0;
      let count = 0;
      let data = Buffer.alloc(read2.length);
      while (pos < read2.length) {
        let buf = this._buffers[count++];
        let len = Math.min(buf.length, read2.length - pos);
        buf.copy(data, pos, 0, len);
        pos += len;
        if (len !== buf.length) {
          this._buffers[--count] = buf.slice(len);
        }
      }
      if (count > 0) {
        this._buffers.splice(0, count);
      }
      this._buffered -= read2.length;
      read2.func.call(this, data);
    };
    ChunkStream.prototype._process = function() {
      try {
        while (this._buffered > 0 && this._reads && this._reads.length > 0) {
          let read2 = this._reads[0];
          if (read2.allowLess) {
            this._processReadAllowingLess(read2);
          } else if (this._buffered >= read2.length) {
            this._processRead(read2);
          } else {
            break;
          }
        }
        if (this._buffers && !this.writable) {
          this._end();
        }
      } catch (ex) {
        this.emit("error", ex);
      }
    };
  }
});

// node_modules/pngjs/lib/interlace.js
var require_interlace = __commonJS({
  "node_modules/pngjs/lib/interlace.js"(exports) {
    "use strict";
    var imagePasses = [
      {
        // pass 1 - 1px
        x: [0],
        y: [0]
      },
      {
        // pass 2 - 1px
        x: [4],
        y: [0]
      },
      {
        // pass 3 - 2px
        x: [0, 4],
        y: [4]
      },
      {
        // pass 4 - 4px
        x: [2, 6],
        y: [0, 4]
      },
      {
        // pass 5 - 8px
        x: [0, 2, 4, 6],
        y: [2, 6]
      },
      {
        // pass 6 - 16px
        x: [1, 3, 5, 7],
        y: [0, 2, 4, 6]
      },
      {
        // pass 7 - 32px
        x: [0, 1, 2, 3, 4, 5, 6, 7],
        y: [1, 3, 5, 7]
      }
    ];
    exports.getImagePasses = function(width, height) {
      let images = [];
      let xLeftOver = width % 8;
      let yLeftOver = height % 8;
      let xRepeats = (width - xLeftOver) / 8;
      let yRepeats = (height - yLeftOver) / 8;
      for (let i = 0; i < imagePasses.length; i++) {
        let pass = imagePasses[i];
        let passWidth = xRepeats * pass.x.length;
        let passHeight = yRepeats * pass.y.length;
        for (let j = 0; j < pass.x.length; j++) {
          if (pass.x[j] < xLeftOver) {
            passWidth++;
          } else {
            break;
          }
        }
        for (let j = 0; j < pass.y.length; j++) {
          if (pass.y[j] < yLeftOver) {
            passHeight++;
          } else {
            break;
          }
        }
        if (passWidth > 0 && passHeight > 0) {
          images.push({ width: passWidth, height: passHeight, index: i });
        }
      }
      return images;
    };
    exports.getInterlaceIterator = function(width) {
      return function(x, y, pass) {
        let outerXLeftOver = x % imagePasses[pass].x.length;
        let outerX = (x - outerXLeftOver) / imagePasses[pass].x.length * 8 + imagePasses[pass].x[outerXLeftOver];
        let outerYLeftOver = y % imagePasses[pass].y.length;
        let outerY = (y - outerYLeftOver) / imagePasses[pass].y.length * 8 + imagePasses[pass].y[outerYLeftOver];
        return outerX * 4 + outerY * width * 4;
      };
    };
  }
});

// node_modules/pngjs/lib/paeth-predictor.js
var require_paeth_predictor = __commonJS({
  "node_modules/pngjs/lib/paeth-predictor.js"(exports, module) {
    "use strict";
    module.exports = function paethPredictor(left, above, upLeft) {
      let paeth = left + above - upLeft;
      let pLeft = Math.abs(paeth - left);
      let pAbove = Math.abs(paeth - above);
      let pUpLeft = Math.abs(paeth - upLeft);
      if (pLeft <= pAbove && pLeft <= pUpLeft) {
        return left;
      }
      if (pAbove <= pUpLeft) {
        return above;
      }
      return upLeft;
    };
  }
});

// node_modules/pngjs/lib/filter-parse.js
var require_filter_parse = __commonJS({
  "node_modules/pngjs/lib/filter-parse.js"(exports, module) {
    "use strict";
    var interlaceUtils = require_interlace();
    var paethPredictor = require_paeth_predictor();
    function getByteWidth(width, bpp, depth) {
      let byteWidth = width * bpp;
      if (depth !== 8) {
        byteWidth = Math.ceil(byteWidth / (8 / depth));
      }
      return byteWidth;
    }
    var Filter = module.exports = function(bitmapInfo, dependencies) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let interlace = bitmapInfo.interlace;
      let bpp = bitmapInfo.bpp;
      let depth = bitmapInfo.depth;
      this.read = dependencies.read;
      this.write = dependencies.write;
      this.complete = dependencies.complete;
      this._imageIndex = 0;
      this._images = [];
      if (interlace) {
        let passes = interlaceUtils.getImagePasses(width, height);
        for (let i = 0; i < passes.length; i++) {
          this._images.push({
            byteWidth: getByteWidth(passes[i].width, bpp, depth),
            height: passes[i].height,
            lineIndex: 0
          });
        }
      } else {
        this._images.push({
          byteWidth: getByteWidth(width, bpp, depth),
          height,
          lineIndex: 0
        });
      }
      if (depth === 8) {
        this._xComparison = bpp;
      } else if (depth === 16) {
        this._xComparison = bpp * 2;
      } else {
        this._xComparison = 1;
      }
    };
    Filter.prototype.start = function() {
      this.read(
        this._images[this._imageIndex].byteWidth + 1,
        this._reverseFilterLine.bind(this)
      );
    };
    Filter.prototype._unFilterType1 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f1Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        unfilteredLine[x] = rawByte + f1Left;
      }
    };
    Filter.prototype._unFilterType2 = function(rawData, unfilteredLine, byteWidth) {
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f2Up = lastLine ? lastLine[x] : 0;
        unfilteredLine[x] = rawByte + f2Up;
      }
    };
    Filter.prototype._unFilterType3 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f3Up = lastLine ? lastLine[x] : 0;
        let f3Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f3Add = Math.floor((f3Left + f3Up) / 2);
        unfilteredLine[x] = rawByte + f3Add;
      }
    };
    Filter.prototype._unFilterType4 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f4Up = lastLine ? lastLine[x] : 0;
        let f4Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f4UpLeft = x > xBiggerThan && lastLine ? lastLine[x - xComparison] : 0;
        let f4Add = paethPredictor(f4Left, f4Up, f4UpLeft);
        unfilteredLine[x] = rawByte + f4Add;
      }
    };
    Filter.prototype._reverseFilterLine = function(rawData) {
      let filter = rawData[0];
      let unfilteredLine;
      let currentImage = this._images[this._imageIndex];
      let byteWidth = currentImage.byteWidth;
      if (filter === 0) {
        unfilteredLine = rawData.slice(1, byteWidth + 1);
      } else {
        unfilteredLine = Buffer.alloc(byteWidth);
        switch (filter) {
          case 1:
            this._unFilterType1(rawData, unfilteredLine, byteWidth);
            break;
          case 2:
            this._unFilterType2(rawData, unfilteredLine, byteWidth);
            break;
          case 3:
            this._unFilterType3(rawData, unfilteredLine, byteWidth);
            break;
          case 4:
            this._unFilterType4(rawData, unfilteredLine, byteWidth);
            break;
          default:
            throw new Error("Unrecognised filter type - " + filter);
        }
      }
      this.write(unfilteredLine);
      currentImage.lineIndex++;
      if (currentImage.lineIndex >= currentImage.height) {
        this._lastLine = null;
        this._imageIndex++;
        currentImage = this._images[this._imageIndex];
      } else {
        this._lastLine = unfilteredLine;
      }
      if (currentImage) {
        this.read(currentImage.byteWidth + 1, this._reverseFilterLine.bind(this));
      } else {
        this._lastLine = null;
        this.complete();
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-async.js
var require_filter_parse_async = __commonJS({
  "node_modules/pngjs/lib/filter-parse-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var ChunkStream = require_chunkstream();
    var Filter = require_filter_parse();
    var FilterAsync = module.exports = function(bitmapInfo) {
      ChunkStream.call(this);
      let buffers = [];
      let that = this;
      this._filter = new Filter(bitmapInfo, {
        read: this.read.bind(this),
        write: function(buffer) {
          buffers.push(buffer);
        },
        complete: function() {
          that.emit("complete", Buffer.concat(buffers));
        }
      });
      this._filter.start();
    };
    util.inherits(FilterAsync, ChunkStream);
  }
});

// node_modules/pngjs/lib/constants.js
var require_constants = __commonJS({
  "node_modules/pngjs/lib/constants.js"(exports, module) {
    "use strict";
    module.exports = {
      PNG_SIGNATURE: [137, 80, 78, 71, 13, 10, 26, 10],
      TYPE_IHDR: 1229472850,
      TYPE_IEND: 1229278788,
      TYPE_IDAT: 1229209940,
      TYPE_PLTE: 1347179589,
      TYPE_tRNS: 1951551059,
      // eslint-disable-line camelcase
      TYPE_gAMA: 1732332865,
      // eslint-disable-line camelcase
      // color-type bits
      COLORTYPE_GRAYSCALE: 0,
      COLORTYPE_PALETTE: 1,
      COLORTYPE_COLOR: 2,
      COLORTYPE_ALPHA: 4,
      // e.g. grayscale and alpha
      // color-type combinations
      COLORTYPE_PALETTE_COLOR: 3,
      COLORTYPE_COLOR_ALPHA: 6,
      COLORTYPE_TO_BPP_MAP: {
        0: 1,
        2: 3,
        3: 1,
        4: 2,
        6: 4
      },
      GAMMA_DIVISION: 1e5
    };
  }
});

// node_modules/pngjs/lib/crc.js
var require_crc = __commonJS({
  "node_modules/pngjs/lib/crc.js"(exports, module) {
    "use strict";
    var crcTable = [];
    (function() {
      for (let i = 0; i < 256; i++) {
        let currentCrc = i;
        for (let j = 0; j < 8; j++) {
          if (currentCrc & 1) {
            currentCrc = 3988292384 ^ currentCrc >>> 1;
          } else {
            currentCrc = currentCrc >>> 1;
          }
        }
        crcTable[i] = currentCrc;
      }
    })();
    var CrcCalculator = module.exports = function() {
      this._crc = -1;
    };
    CrcCalculator.prototype.write = function(data) {
      for (let i = 0; i < data.length; i++) {
        this._crc = crcTable[(this._crc ^ data[i]) & 255] ^ this._crc >>> 8;
      }
      return true;
    };
    CrcCalculator.prototype.crc32 = function() {
      return this._crc ^ -1;
    };
    CrcCalculator.crc32 = function(buf) {
      let crc = -1;
      for (let i = 0; i < buf.length; i++) {
        crc = crcTable[(crc ^ buf[i]) & 255] ^ crc >>> 8;
      }
      return crc ^ -1;
    };
  }
});

// node_modules/pngjs/lib/parser.js
var require_parser2 = __commonJS({
  "node_modules/pngjs/lib/parser.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    var CrcCalculator = require_crc();
    var Parser = module.exports = function(options, dependencies) {
      this._options = options;
      options.checkCRC = options.checkCRC !== false;
      this._hasIHDR = false;
      this._hasIEND = false;
      this._emittedHeadersFinished = false;
      this._palette = [];
      this._colorType = 0;
      this._chunks = {};
      this._chunks[constants.TYPE_IHDR] = this._handleIHDR.bind(this);
      this._chunks[constants.TYPE_IEND] = this._handleIEND.bind(this);
      this._chunks[constants.TYPE_IDAT] = this._handleIDAT.bind(this);
      this._chunks[constants.TYPE_PLTE] = this._handlePLTE.bind(this);
      this._chunks[constants.TYPE_tRNS] = this._handleTRNS.bind(this);
      this._chunks[constants.TYPE_gAMA] = this._handleGAMA.bind(this);
      this.read = dependencies.read;
      this.error = dependencies.error;
      this.metadata = dependencies.metadata;
      this.gamma = dependencies.gamma;
      this.transColor = dependencies.transColor;
      this.palette = dependencies.palette;
      this.parsed = dependencies.parsed;
      this.inflateData = dependencies.inflateData;
      this.finished = dependencies.finished;
      this.simpleTransparency = dependencies.simpleTransparency;
      this.headersFinished = dependencies.headersFinished || function() {
      };
    };
    Parser.prototype.start = function() {
      this.read(constants.PNG_SIGNATURE.length, this._parseSignature.bind(this));
    };
    Parser.prototype._parseSignature = function(data) {
      let signature = constants.PNG_SIGNATURE;
      for (let i = 0; i < signature.length; i++) {
        if (data[i] !== signature[i]) {
          this.error(new Error("Invalid file signature"));
          return;
        }
      }
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._parseChunkBegin = function(data) {
      let length = data.readUInt32BE(0);
      let type = data.readUInt32BE(4);
      let name = "";
      for (let i = 4; i < 8; i++) {
        name += String.fromCharCode(data[i]);
      }
      let ancillary = Boolean(data[4] & 32);
      if (!this._hasIHDR && type !== constants.TYPE_IHDR) {
        this.error(new Error("Expected IHDR on beggining"));
        return;
      }
      this._crc = new CrcCalculator();
      this._crc.write(Buffer.from(name));
      if (this._chunks[type]) {
        return this._chunks[type](length);
      }
      if (!ancillary) {
        this.error(new Error("Unsupported critical chunk type " + name));
        return;
      }
      this.read(length + 4, this._skipChunk.bind(this));
    };
    Parser.prototype._skipChunk = function() {
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._handleChunkEnd = function() {
      this.read(4, this._parseChunkEnd.bind(this));
    };
    Parser.prototype._parseChunkEnd = function(data) {
      let fileCrc = data.readInt32BE(0);
      let calcCrc = this._crc.crc32();
      if (this._options.checkCRC && calcCrc !== fileCrc) {
        this.error(new Error("Crc error - " + fileCrc + " - " + calcCrc));
        return;
      }
      if (!this._hasIEND) {
        this.read(8, this._parseChunkBegin.bind(this));
      }
    };
    Parser.prototype._handleIHDR = function(length) {
      this.read(length, this._parseIHDR.bind(this));
    };
    Parser.prototype._parseIHDR = function(data) {
      this._crc.write(data);
      let width = data.readUInt32BE(0);
      let height = data.readUInt32BE(4);
      let depth = data[8];
      let colorType = data[9];
      let compr = data[10];
      let filter = data[11];
      let interlace = data[12];
      if (depth !== 8 && depth !== 4 && depth !== 2 && depth !== 1 && depth !== 16) {
        this.error(new Error("Unsupported bit depth " + depth));
        return;
      }
      if (!(colorType in constants.COLORTYPE_TO_BPP_MAP)) {
        this.error(new Error("Unsupported color type"));
        return;
      }
      if (compr !== 0) {
        this.error(new Error("Unsupported compression method"));
        return;
      }
      if (filter !== 0) {
        this.error(new Error("Unsupported filter method"));
        return;
      }
      if (interlace !== 0 && interlace !== 1) {
        this.error(new Error("Unsupported interlace method"));
        return;
      }
      this._colorType = colorType;
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._colorType];
      this._hasIHDR = true;
      this.metadata({
        width,
        height,
        depth,
        interlace: Boolean(interlace),
        palette: Boolean(colorType & constants.COLORTYPE_PALETTE),
        color: Boolean(colorType & constants.COLORTYPE_COLOR),
        alpha: Boolean(colorType & constants.COLORTYPE_ALPHA),
        bpp,
        colorType
      });
      this._handleChunkEnd();
    };
    Parser.prototype._handlePLTE = function(length) {
      this.read(length, this._parsePLTE.bind(this));
    };
    Parser.prototype._parsePLTE = function(data) {
      this._crc.write(data);
      let entries = Math.floor(data.length / 3);
      for (let i = 0; i < entries; i++) {
        this._palette.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2], 255]);
      }
      this.palette(this._palette);
      this._handleChunkEnd();
    };
    Parser.prototype._handleTRNS = function(length) {
      this.simpleTransparency();
      this.read(length, this._parseTRNS.bind(this));
    };
    Parser.prototype._parseTRNS = function(data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR) {
        if (this._palette.length === 0) {
          this.error(new Error("Transparency chunk must be after palette"));
          return;
        }
        if (data.length > this._palette.length) {
          this.error(new Error("More transparent colors than palette size"));
          return;
        }
        for (let i = 0; i < data.length; i++) {
          this._palette[i][3] = data[i];
        }
        this.palette(this._palette);
      }
      if (this._colorType === constants.COLORTYPE_GRAYSCALE) {
        this.transColor([data.readUInt16BE(0)]);
      }
      if (this._colorType === constants.COLORTYPE_COLOR) {
        this.transColor([
          data.readUInt16BE(0),
          data.readUInt16BE(2),
          data.readUInt16BE(4)
        ]);
      }
      this._handleChunkEnd();
    };
    Parser.prototype._handleGAMA = function(length) {
      this.read(length, this._parseGAMA.bind(this));
    };
    Parser.prototype._parseGAMA = function(data) {
      this._crc.write(data);
      this.gamma(data.readUInt32BE(0) / constants.GAMMA_DIVISION);
      this._handleChunkEnd();
    };
    Parser.prototype._handleIDAT = function(length) {
      if (!this._emittedHeadersFinished) {
        this._emittedHeadersFinished = true;
        this.headersFinished();
      }
      this.read(-length, this._parseIDAT.bind(this, length));
    };
    Parser.prototype._parseIDAT = function(length, data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR && this._palette.length === 0) {
        throw new Error("Expected palette not found");
      }
      this.inflateData(data);
      let leftOverLength = length - data.length;
      if (leftOverLength > 0) {
        this._handleIDAT(leftOverLength);
      } else {
        this._handleChunkEnd();
      }
    };
    Parser.prototype._handleIEND = function(length) {
      this.read(length, this._parseIEND.bind(this));
    };
    Parser.prototype._parseIEND = function(data) {
      this._crc.write(data);
      this._hasIEND = true;
      this._handleChunkEnd();
      if (this.finished) {
        this.finished();
      }
    };
  }
});

// node_modules/pngjs/lib/bitmapper.js
var require_bitmapper = __commonJS({
  "node_modules/pngjs/lib/bitmapper.js"(exports) {
    "use strict";
    var interlaceUtils = require_interlace();
    var pixelBppMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos === data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = 255;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 1 >= data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = data[rawPos + 1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 2 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = 255;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 3 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = data[rawPos + 3];
      }
    ];
    var pixelBppCustomMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = maxBit;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, pixelData, pxPos) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = pixelData[1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = maxBit;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, pixelData, pxPos) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = pixelData[3];
      }
    ];
    function bitRetriever(data, depth) {
      let leftOver = [];
      let i = 0;
      function split() {
        if (i === data.length) {
          throw new Error("Ran out of data");
        }
        let byte = data[i];
        i++;
        let byte8, byte7, byte6, byte5, byte4, byte3, byte2, byte1;
        switch (depth) {
          default:
            throw new Error("unrecognised depth");
          case 16:
            byte2 = data[i];
            i++;
            leftOver.push((byte << 8) + byte2);
            break;
          case 4:
            byte2 = byte & 15;
            byte1 = byte >> 4;
            leftOver.push(byte1, byte2);
            break;
          case 2:
            byte4 = byte & 3;
            byte3 = byte >> 2 & 3;
            byte2 = byte >> 4 & 3;
            byte1 = byte >> 6 & 3;
            leftOver.push(byte1, byte2, byte3, byte4);
            break;
          case 1:
            byte8 = byte & 1;
            byte7 = byte >> 1 & 1;
            byte6 = byte >> 2 & 1;
            byte5 = byte >> 3 & 1;
            byte4 = byte >> 4 & 1;
            byte3 = byte >> 5 & 1;
            byte2 = byte >> 6 & 1;
            byte1 = byte >> 7 & 1;
            leftOver.push(byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8);
            break;
        }
      }
      return {
        get: function(count) {
          while (leftOver.length < count) {
            split();
          }
          let returner = leftOver.slice(0, count);
          leftOver = leftOver.slice(count);
          return returner;
        },
        resetAfterLine: function() {
          leftOver.length = 0;
        },
        end: function() {
          if (i !== data.length) {
            throw new Error("extra data found");
          }
        }
      };
    }
    function mapImage8Bit(image, pxData, getPxPos, bpp, data, rawPos) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppMapper[bpp](pxData, data, pxPos, rawPos);
          rawPos += bpp;
        }
      }
      return rawPos;
    }
    function mapImageCustomBit(image, pxData, getPxPos, bpp, bits, maxBit) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pixelData = bits.get(bpp);
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppCustomMapper[bpp](pxData, pixelData, pxPos, maxBit);
        }
        bits.resetAfterLine();
      }
    }
    exports.dataToBitMap = function(data, bitmapInfo) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let depth = bitmapInfo.depth;
      let bpp = bitmapInfo.bpp;
      let interlace = bitmapInfo.interlace;
      let bits;
      if (depth !== 8) {
        bits = bitRetriever(data, depth);
      }
      let pxData;
      if (depth <= 8) {
        pxData = Buffer.alloc(width * height * 4);
      } else {
        pxData = new Uint16Array(width * height * 4);
      }
      let maxBit = Math.pow(2, depth) - 1;
      let rawPos = 0;
      let images;
      let getPxPos;
      if (interlace) {
        images = interlaceUtils.getImagePasses(width, height);
        getPxPos = interlaceUtils.getInterlaceIterator(width, height);
      } else {
        let nonInterlacedPxPos = 0;
        getPxPos = function() {
          let returner = nonInterlacedPxPos;
          nonInterlacedPxPos += 4;
          return returner;
        };
        images = [{ width, height }];
      }
      for (let imageIndex = 0; imageIndex < images.length; imageIndex++) {
        if (depth === 8) {
          rawPos = mapImage8Bit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            data,
            rawPos
          );
        } else {
          mapImageCustomBit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            bits,
            maxBit
          );
        }
      }
      if (depth === 8) {
        if (rawPos !== data.length) {
          throw new Error("extra data found");
        }
      } else {
        bits.end();
      }
      return pxData;
    };
  }
});

// node_modules/pngjs/lib/format-normaliser.js
var require_format_normaliser = __commonJS({
  "node_modules/pngjs/lib/format-normaliser.js"(exports, module) {
    "use strict";
    function dePalette(indata, outdata, width, height, palette) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let color = palette[indata[pxPos]];
          if (!color) {
            throw new Error("index " + indata[pxPos] + " not in palette");
          }
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = color[i];
          }
          pxPos += 4;
        }
      }
    }
    function replaceTransparentColor(indata, outdata, width, height, transColor) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let makeTrans = false;
          if (transColor.length === 1) {
            if (transColor[0] === indata[pxPos]) {
              makeTrans = true;
            }
          } else if (transColor[0] === indata[pxPos] && transColor[1] === indata[pxPos + 1] && transColor[2] === indata[pxPos + 2]) {
            makeTrans = true;
          }
          if (makeTrans) {
            for (let i = 0; i < 4; i++) {
              outdata[pxPos + i] = 0;
            }
          }
          pxPos += 4;
        }
      }
    }
    function scaleDepth(indata, outdata, width, height, depth) {
      let maxOutSample = 255;
      let maxInSample = Math.pow(2, depth) - 1;
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = Math.floor(
              indata[pxPos + i] * maxOutSample / maxInSample + 0.5
            );
          }
          pxPos += 4;
        }
      }
    }
    module.exports = function(indata, imageData, skipRescale = false) {
      let depth = imageData.depth;
      let width = imageData.width;
      let height = imageData.height;
      let colorType = imageData.colorType;
      let transColor = imageData.transColor;
      let palette = imageData.palette;
      let outdata = indata;
      if (colorType === 3) {
        dePalette(indata, outdata, width, height, palette);
      } else {
        if (transColor) {
          replaceTransparentColor(indata, outdata, width, height, transColor);
        }
        if (depth !== 8 && !skipRescale) {
          if (depth === 16) {
            outdata = Buffer.alloc(width * height * 4);
          }
          scaleDepth(indata, outdata, width, height, depth);
        }
      }
      return outdata;
    };
  }
});

// node_modules/pngjs/lib/parser-async.js
var require_parser_async = __commonJS({
  "node_modules/pngjs/lib/parser-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var zlib = __require("zlib");
    var ChunkStream = require_chunkstream();
    var FilterAsync = require_filter_parse_async();
    var Parser = require_parser2();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    var ParserAsync = module.exports = function(options) {
      ChunkStream.call(this);
      this._parser = new Parser(options, {
        read: this.read.bind(this),
        error: this._handleError.bind(this),
        metadata: this._handleMetaData.bind(this),
        gamma: this.emit.bind(this, "gamma"),
        palette: this._handlePalette.bind(this),
        transColor: this._handleTransColor.bind(this),
        finished: this._finished.bind(this),
        inflateData: this._inflateData.bind(this),
        simpleTransparency: this._simpleTransparency.bind(this),
        headersFinished: this._headersFinished.bind(this)
      });
      this._options = options;
      this.writable = true;
      this._parser.start();
    };
    util.inherits(ParserAsync, ChunkStream);
    ParserAsync.prototype._handleError = function(err) {
      this.emit("error", err);
      this.writable = false;
      this.destroy();
      if (this._inflate && this._inflate.destroy) {
        this._inflate.destroy();
      }
      if (this._filter) {
        this._filter.destroy();
        this._filter.on("error", function() {
        });
      }
      this.errord = true;
    };
    ParserAsync.prototype._inflateData = function(data) {
      if (!this._inflate) {
        if (this._bitmapInfo.interlace) {
          this._inflate = zlib.createInflate();
          this._inflate.on("error", this.emit.bind(this, "error"));
          this._filter.on("complete", this._complete.bind(this));
          this._inflate.pipe(this._filter);
        } else {
          let rowSize = (this._bitmapInfo.width * this._bitmapInfo.bpp * this._bitmapInfo.depth + 7 >> 3) + 1;
          let imageSize = rowSize * this._bitmapInfo.height;
          let chunkSize = Math.max(imageSize, zlib.Z_MIN_CHUNK);
          this._inflate = zlib.createInflate({ chunkSize });
          let leftToInflate = imageSize;
          let emitError = this.emit.bind(this, "error");
          this._inflate.on("error", function(err) {
            if (!leftToInflate) {
              return;
            }
            emitError(err);
          });
          this._filter.on("complete", this._complete.bind(this));
          let filterWrite = this._filter.write.bind(this._filter);
          this._inflate.on("data", function(chunk) {
            if (!leftToInflate) {
              return;
            }
            if (chunk.length > leftToInflate) {
              chunk = chunk.slice(0, leftToInflate);
            }
            leftToInflate -= chunk.length;
            filterWrite(chunk);
          });
          this._inflate.on("end", this._filter.end.bind(this._filter));
        }
      }
      this._inflate.write(data);
    };
    ParserAsync.prototype._handleMetaData = function(metaData) {
      this._metaData = metaData;
      this._bitmapInfo = Object.create(metaData);
      this._filter = new FilterAsync(this._bitmapInfo);
    };
    ParserAsync.prototype._handleTransColor = function(transColor) {
      this._bitmapInfo.transColor = transColor;
    };
    ParserAsync.prototype._handlePalette = function(palette) {
      this._bitmapInfo.palette = palette;
    };
    ParserAsync.prototype._simpleTransparency = function() {
      this._metaData.alpha = true;
    };
    ParserAsync.prototype._headersFinished = function() {
      this.emit("metadata", this._metaData);
    };
    ParserAsync.prototype._finished = function() {
      if (this.errord) {
        return;
      }
      if (!this._inflate) {
        this.emit("error", "No Inflate block");
      } else {
        this._inflate.end();
      }
    };
    ParserAsync.prototype._complete = function(filteredData) {
      if (this.errord) {
        return;
      }
      let normalisedBitmapData;
      try {
        let bitmapData = bitmapper.dataToBitMap(filteredData, this._bitmapInfo);
        normalisedBitmapData = formatNormaliser(
          bitmapData,
          this._bitmapInfo,
          this._options.skipRescale
        );
        bitmapData = null;
      } catch (ex) {
        this._handleError(ex);
        return;
      }
      this.emit("parsed", normalisedBitmapData);
    };
  }
});

// node_modules/pngjs/lib/bitpacker.js
var require_bitpacker = __commonJS({
  "node_modules/pngjs/lib/bitpacker.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    module.exports = function(dataIn, width, height, options) {
      let outHasAlpha = [constants.COLORTYPE_COLOR_ALPHA, constants.COLORTYPE_ALPHA].indexOf(
        options.colorType
      ) !== -1;
      if (options.colorType === options.inputColorType) {
        let bigEndian = (function() {
          let buffer = new ArrayBuffer(2);
          new DataView(buffer).setInt16(
            0,
            256,
            true
            /* littleEndian */
          );
          return new Int16Array(buffer)[0] !== 256;
        })();
        if (options.bitDepth === 8 || options.bitDepth === 16 && bigEndian) {
          return dataIn;
        }
      }
      let data = options.bitDepth !== 16 ? dataIn : new Uint16Array(dataIn.buffer);
      let maxValue = 255;
      let inBpp = constants.COLORTYPE_TO_BPP_MAP[options.inputColorType];
      if (inBpp === 4 && !options.inputHasAlpha) {
        inBpp = 3;
      }
      let outBpp = constants.COLORTYPE_TO_BPP_MAP[options.colorType];
      if (options.bitDepth === 16) {
        maxValue = 65535;
        outBpp *= 2;
      }
      let outData = Buffer.alloc(width * height * outBpp);
      let inIndex = 0;
      let outIndex = 0;
      let bgColor = options.bgColor || {};
      if (bgColor.red === void 0) {
        bgColor.red = maxValue;
      }
      if (bgColor.green === void 0) {
        bgColor.green = maxValue;
      }
      if (bgColor.blue === void 0) {
        bgColor.blue = maxValue;
      }
      function getRGBA() {
        let red;
        let green;
        let blue;
        let alpha = maxValue;
        switch (options.inputColorType) {
          case constants.COLORTYPE_COLOR_ALPHA:
            alpha = data[inIndex + 3];
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_COLOR:
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_ALPHA:
            alpha = data[inIndex + 1];
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          case constants.COLORTYPE_GRAYSCALE:
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          default:
            throw new Error(
              "input color type:" + options.inputColorType + " is not supported at present"
            );
        }
        if (options.inputHasAlpha) {
          if (!outHasAlpha) {
            alpha /= maxValue;
            red = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.red + alpha * red), 0),
              maxValue
            );
            green = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.green + alpha * green), 0),
              maxValue
            );
            blue = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.blue + alpha * blue), 0),
              maxValue
            );
          }
        }
        return { red, green, blue, alpha };
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let rgba = getRGBA(data, inIndex);
          switch (options.colorType) {
            case constants.COLORTYPE_COLOR_ALPHA:
            case constants.COLORTYPE_COLOR:
              if (options.bitDepth === 8) {
                outData[outIndex] = rgba.red;
                outData[outIndex + 1] = rgba.green;
                outData[outIndex + 2] = rgba.blue;
                if (outHasAlpha) {
                  outData[outIndex + 3] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(rgba.red, outIndex);
                outData.writeUInt16BE(rgba.green, outIndex + 2);
                outData.writeUInt16BE(rgba.blue, outIndex + 4);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 6);
                }
              }
              break;
            case constants.COLORTYPE_ALPHA:
            case constants.COLORTYPE_GRAYSCALE: {
              let grayscale = (rgba.red + rgba.green + rgba.blue) / 3;
              if (options.bitDepth === 8) {
                outData[outIndex] = grayscale;
                if (outHasAlpha) {
                  outData[outIndex + 1] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(grayscale, outIndex);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 2);
                }
              }
              break;
            }
            default:
              throw new Error("unrecognised color Type " + options.colorType);
          }
          inIndex += inBpp;
          outIndex += outBpp;
        }
      }
      return outData;
    };
  }
});

// node_modules/pngjs/lib/filter-pack.js
var require_filter_pack = __commonJS({
  "node_modules/pngjs/lib/filter-pack.js"(exports, module) {
    "use strict";
    var paethPredictor = require_paeth_predictor();
    function filterNone(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        rawData[rawPos + x] = pxData[pxPos + x];
      }
    }
    function filterSumNone(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let i = pxPos; i < length; i++) {
        sum += Math.abs(pxData[i]);
      }
      return sum;
    }
    function filterSub(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumSub(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterUp(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - up;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumUp(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let x = pxPos; x < length; x++) {
        let up = pxPos > 0 ? pxData[x - byteWidth] : 0;
        let val = pxData[x] - up;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterAvg(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumAvg(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterPaeth(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumPaeth(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        sum += Math.abs(val);
      }
      return sum;
    }
    var filters = {
      0: filterNone,
      1: filterSub,
      2: filterUp,
      3: filterAvg,
      4: filterPaeth
    };
    var filterSums = {
      0: filterSumNone,
      1: filterSumSub,
      2: filterSumUp,
      3: filterSumAvg,
      4: filterSumPaeth
    };
    module.exports = function(pxData, width, height, options, bpp) {
      let filterTypes;
      if (!("filterType" in options) || options.filterType === -1) {
        filterTypes = [0, 1, 2, 3, 4];
      } else if (typeof options.filterType === "number") {
        filterTypes = [options.filterType];
      } else {
        throw new Error("unrecognised filter types");
      }
      if (options.bitDepth === 16) {
        bpp *= 2;
      }
      let byteWidth = width * bpp;
      let rawPos = 0;
      let pxPos = 0;
      let rawData = Buffer.alloc((byteWidth + 1) * height);
      let sel = filterTypes[0];
      for (let y = 0; y < height; y++) {
        if (filterTypes.length > 1) {
          let min = Infinity;
          for (let i = 0; i < filterTypes.length; i++) {
            let sum = filterSums[filterTypes[i]](pxData, pxPos, byteWidth, bpp);
            if (sum < min) {
              sel = filterTypes[i];
              min = sum;
            }
          }
        }
        rawData[rawPos] = sel;
        rawPos++;
        filters[sel](pxData, pxPos, byteWidth, rawData, rawPos, bpp);
        rawPos += byteWidth;
        pxPos += byteWidth;
      }
      return rawData;
    };
  }
});

// node_modules/pngjs/lib/packer.js
var require_packer = __commonJS({
  "node_modules/pngjs/lib/packer.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    var CrcStream = require_crc();
    var bitPacker = require_bitpacker();
    var filter = require_filter_pack();
    var zlib = __require("zlib");
    var Packer = module.exports = function(options) {
      this._options = options;
      options.deflateChunkSize = options.deflateChunkSize || 32 * 1024;
      options.deflateLevel = options.deflateLevel != null ? options.deflateLevel : 9;
      options.deflateStrategy = options.deflateStrategy != null ? options.deflateStrategy : 3;
      options.inputHasAlpha = options.inputHasAlpha != null ? options.inputHasAlpha : true;
      options.deflateFactory = options.deflateFactory || zlib.createDeflate;
      options.bitDepth = options.bitDepth || 8;
      options.colorType = typeof options.colorType === "number" ? options.colorType : constants.COLORTYPE_COLOR_ALPHA;
      options.inputColorType = typeof options.inputColorType === "number" ? options.inputColorType : constants.COLORTYPE_COLOR_ALPHA;
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.colorType) === -1) {
        throw new Error(
          "option color type:" + options.colorType + " is not supported at present"
        );
      }
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.inputColorType) === -1) {
        throw new Error(
          "option input color type:" + options.inputColorType + " is not supported at present"
        );
      }
      if (options.bitDepth !== 8 && options.bitDepth !== 16) {
        throw new Error(
          "option bit depth:" + options.bitDepth + " is not supported at present"
        );
      }
    };
    Packer.prototype.getDeflateOptions = function() {
      return {
        chunkSize: this._options.deflateChunkSize,
        level: this._options.deflateLevel,
        strategy: this._options.deflateStrategy
      };
    };
    Packer.prototype.createDeflate = function() {
      return this._options.deflateFactory(this.getDeflateOptions());
    };
    Packer.prototype.filterData = function(data, width, height) {
      let packedData = bitPacker(data, width, height, this._options);
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._options.colorType];
      let filteredData = filter(packedData, width, height, this._options, bpp);
      return filteredData;
    };
    Packer.prototype._packChunk = function(type, data) {
      let len = data ? data.length : 0;
      let buf = Buffer.alloc(len + 12);
      buf.writeUInt32BE(len, 0);
      buf.writeUInt32BE(type, 4);
      if (data) {
        data.copy(buf, 8);
      }
      buf.writeInt32BE(
        CrcStream.crc32(buf.slice(4, buf.length - 4)),
        buf.length - 4
      );
      return buf;
    };
    Packer.prototype.packGAMA = function(gamma) {
      let buf = Buffer.alloc(4);
      buf.writeUInt32BE(Math.floor(gamma * constants.GAMMA_DIVISION), 0);
      return this._packChunk(constants.TYPE_gAMA, buf);
    };
    Packer.prototype.packIHDR = function(width, height) {
      let buf = Buffer.alloc(13);
      buf.writeUInt32BE(width, 0);
      buf.writeUInt32BE(height, 4);
      buf[8] = this._options.bitDepth;
      buf[9] = this._options.colorType;
      buf[10] = 0;
      buf[11] = 0;
      buf[12] = 0;
      return this._packChunk(constants.TYPE_IHDR, buf);
    };
    Packer.prototype.packIDAT = function(data) {
      return this._packChunk(constants.TYPE_IDAT, data);
    };
    Packer.prototype.packIEND = function() {
      return this._packChunk(constants.TYPE_IEND, null);
    };
  }
});

// node_modules/pngjs/lib/packer-async.js
var require_packer_async = __commonJS({
  "node_modules/pngjs/lib/packer-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var constants = require_constants();
    var Packer = require_packer();
    var PackerAsync = module.exports = function(opt) {
      Stream.call(this);
      let options = opt || {};
      this._packer = new Packer(options);
      this._deflate = this._packer.createDeflate();
      this.readable = true;
    };
    util.inherits(PackerAsync, Stream);
    PackerAsync.prototype.pack = function(data, width, height, gamma) {
      this.emit("data", Buffer.from(constants.PNG_SIGNATURE));
      this.emit("data", this._packer.packIHDR(width, height));
      if (gamma) {
        this.emit("data", this._packer.packGAMA(gamma));
      }
      let filteredData = this._packer.filterData(data, width, height);
      this._deflate.on("error", this.emit.bind(this, "error"));
      this._deflate.on(
        "data",
        function(compressedData) {
          this.emit("data", this._packer.packIDAT(compressedData));
        }.bind(this)
      );
      this._deflate.on(
        "end",
        function() {
          this.emit("data", this._packer.packIEND());
          this.emit("end");
        }.bind(this)
      );
      this._deflate.end(filteredData);
    };
  }
});

// node_modules/pngjs/lib/sync-inflate.js
var require_sync_inflate = __commonJS({
  "node_modules/pngjs/lib/sync-inflate.js"(exports, module) {
    "use strict";
    var assert = __require("assert").ok;
    var zlib = __require("zlib");
    var util = __require("util");
    var kMaxLength = __require("buffer").kMaxLength;
    function Inflate(opts) {
      if (!(this instanceof Inflate)) {
        return new Inflate(opts);
      }
      if (opts && opts.chunkSize < zlib.Z_MIN_CHUNK) {
        opts.chunkSize = zlib.Z_MIN_CHUNK;
      }
      zlib.Inflate.call(this, opts);
      this._offset = this._offset === void 0 ? this._outOffset : this._offset;
      this._buffer = this._buffer || this._outBuffer;
      if (opts && opts.maxLength != null) {
        this._maxLength = opts.maxLength;
      }
    }
    function createInflate(opts) {
      return new Inflate(opts);
    }
    function _close(engine, callback) {
      if (callback) {
        process.nextTick(callback);
      }
      if (!engine._handle) {
        return;
      }
      engine._handle.close();
      engine._handle = null;
    }
    Inflate.prototype._processChunk = function(chunk, flushFlag, asyncCb) {
      if (typeof asyncCb === "function") {
        return zlib.Inflate._processChunk.call(this, chunk, flushFlag, asyncCb);
      }
      let self = this;
      let availInBefore = chunk && chunk.length;
      let availOutBefore = this._chunkSize - this._offset;
      let leftToInflate = this._maxLength;
      let inOff = 0;
      let buffers = [];
      let nread = 0;
      let error;
      this.on("error", function(err) {
        error = err;
      });
      function handleChunk(availInAfter, availOutAfter) {
        if (self._hadError) {
          return;
        }
        let have = availOutBefore - availOutAfter;
        assert(have >= 0, "have should not go down");
        if (have > 0) {
          let out = self._buffer.slice(self._offset, self._offset + have);
          self._offset += have;
          if (out.length > leftToInflate) {
            out = out.slice(0, leftToInflate);
          }
          buffers.push(out);
          nread += out.length;
          leftToInflate -= out.length;
          if (leftToInflate === 0) {
            return false;
          }
        }
        if (availOutAfter === 0 || self._offset >= self._chunkSize) {
          availOutBefore = self._chunkSize;
          self._offset = 0;
          self._buffer = Buffer.allocUnsafe(self._chunkSize);
        }
        if (availOutAfter === 0) {
          inOff += availInBefore - availInAfter;
          availInBefore = availInAfter;
          return true;
        }
        return false;
      }
      assert(this._handle, "zlib binding closed");
      let res;
      do {
        res = this._handle.writeSync(
          flushFlag,
          chunk,
          // in
          inOff,
          // in_off
          availInBefore,
          // in_len
          this._buffer,
          // out
          this._offset,
          //out_off
          availOutBefore
        );
        res = res || this._writeState;
      } while (!this._hadError && handleChunk(res[0], res[1]));
      if (this._hadError) {
        throw error;
      }
      if (nread >= kMaxLength) {
        _close(this);
        throw new RangeError(
          "Cannot create final Buffer. It would be larger than 0x" + kMaxLength.toString(16) + " bytes"
        );
      }
      let buf = Buffer.concat(buffers, nread);
      _close(this);
      return buf;
    };
    util.inherits(Inflate, zlib.Inflate);
    function zlibBufferSync(engine, buffer) {
      if (typeof buffer === "string") {
        buffer = Buffer.from(buffer);
      }
      if (!(buffer instanceof Buffer)) {
        throw new TypeError("Not a string or buffer");
      }
      let flushFlag = engine._finishFlushFlag;
      if (flushFlag == null) {
        flushFlag = zlib.Z_FINISH;
      }
      return engine._processChunk(buffer, flushFlag);
    }
    function inflateSync(buffer, opts) {
      return zlibBufferSync(new Inflate(opts), buffer);
    }
    module.exports = exports = inflateSync;
    exports.Inflate = Inflate;
    exports.createInflate = createInflate;
    exports.inflateSync = inflateSync;
  }
});

// node_modules/pngjs/lib/sync-reader.js
var require_sync_reader = __commonJS({
  "node_modules/pngjs/lib/sync-reader.js"(exports, module) {
    "use strict";
    var SyncReader = module.exports = function(buffer) {
      this._buffer = buffer;
      this._reads = [];
    };
    SyncReader.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
    };
    SyncReader.prototype.process = function() {
      while (this._reads.length > 0 && this._buffer.length) {
        let read2 = this._reads[0];
        if (this._buffer.length && (this._buffer.length >= read2.length || read2.allowLess)) {
          this._reads.shift();
          let buf = this._buffer;
          this._buffer = buf.slice(read2.length);
          read2.func.call(this, buf.slice(0, read2.length));
        } else {
          break;
        }
      }
      if (this._reads.length > 0) {
        throw new Error("There are some read requests waitng on finished stream");
      }
      if (this._buffer.length > 0) {
        throw new Error("unrecognised content at end of stream");
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-sync.js
var require_filter_parse_sync = __commonJS({
  "node_modules/pngjs/lib/filter-parse-sync.js"(exports) {
    "use strict";
    var SyncReader = require_sync_reader();
    var Filter = require_filter_parse();
    exports.process = function(inBuffer, bitmapInfo) {
      let outBuffers = [];
      let reader = new SyncReader(inBuffer);
      let filter = new Filter(bitmapInfo, {
        read: reader.read.bind(reader),
        write: function(bufferPart) {
          outBuffers.push(bufferPart);
        },
        complete: function() {
        }
      });
      filter.start();
      reader.process();
      return Buffer.concat(outBuffers);
    };
  }
});

// node_modules/pngjs/lib/parser-sync.js
var require_parser_sync = __commonJS({
  "node_modules/pngjs/lib/parser-sync.js"(exports, module) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = __require("zlib");
    var inflateSync = require_sync_inflate();
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var SyncReader = require_sync_reader();
    var FilterSync = require_filter_parse_sync();
    var Parser = require_parser2();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    module.exports = function(buffer, options) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let err;
      function handleError(_err_) {
        err = _err_;
      }
      let metaData;
      function handleMetaData(_metaData_) {
        metaData = _metaData_;
      }
      function handleTransColor(transColor) {
        metaData.transColor = transColor;
      }
      function handlePalette(palette) {
        metaData.palette = palette;
      }
      function handleSimpleTransparency() {
        metaData.alpha = true;
      }
      let gamma;
      function handleGamma(_gamma_) {
        gamma = _gamma_;
      }
      let inflateDataList = [];
      function handleInflateData(inflatedData2) {
        inflateDataList.push(inflatedData2);
      }
      let reader = new SyncReader(buffer);
      let parser = new Parser(options, {
        read: reader.read.bind(reader),
        error: handleError,
        metadata: handleMetaData,
        gamma: handleGamma,
        palette: handlePalette,
        transColor: handleTransColor,
        inflateData: handleInflateData,
        simpleTransparency: handleSimpleTransparency
      });
      parser.start();
      reader.process();
      if (err) {
        throw err;
      }
      let inflateData = Buffer.concat(inflateDataList);
      inflateDataList.length = 0;
      let inflatedData;
      if (metaData.interlace) {
        inflatedData = zlib.inflateSync(inflateData);
      } else {
        let rowSize = (metaData.width * metaData.bpp * metaData.depth + 7 >> 3) + 1;
        let imageSize = rowSize * metaData.height;
        inflatedData = inflateSync(inflateData, {
          chunkSize: imageSize,
          maxLength: imageSize
        });
      }
      inflateData = null;
      if (!inflatedData || !inflatedData.length) {
        throw new Error("bad png - invalid inflate data response");
      }
      let unfilteredData = FilterSync.process(inflatedData, metaData);
      inflateData = null;
      let bitmapData = bitmapper.dataToBitMap(unfilteredData, metaData);
      unfilteredData = null;
      let normalisedBitmapData = formatNormaliser(
        bitmapData,
        metaData,
        options.skipRescale
      );
      metaData.data = normalisedBitmapData;
      metaData.gamma = gamma || 0;
      return metaData;
    };
  }
});

// node_modules/pngjs/lib/packer-sync.js
var require_packer_sync = __commonJS({
  "node_modules/pngjs/lib/packer-sync.js"(exports, module) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = __require("zlib");
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var constants = require_constants();
    var Packer = require_packer();
    module.exports = function(metaData, opt) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let options = opt || {};
      let packer = new Packer(options);
      let chunks = [];
      chunks.push(Buffer.from(constants.PNG_SIGNATURE));
      chunks.push(packer.packIHDR(metaData.width, metaData.height));
      if (metaData.gamma) {
        chunks.push(packer.packGAMA(metaData.gamma));
      }
      let filteredData = packer.filterData(
        metaData.data,
        metaData.width,
        metaData.height
      );
      let compressedData = zlib.deflateSync(
        filteredData,
        packer.getDeflateOptions()
      );
      filteredData = null;
      if (!compressedData || !compressedData.length) {
        throw new Error("bad png - invalid compressed data response");
      }
      chunks.push(packer.packIDAT(compressedData));
      chunks.push(packer.packIEND());
      return Buffer.concat(chunks);
    };
  }
});

// node_modules/pngjs/lib/png-sync.js
var require_png_sync = __commonJS({
  "node_modules/pngjs/lib/png-sync.js"(exports) {
    "use strict";
    var parse = require_parser_sync();
    var pack = require_packer_sync();
    exports.read = function(buffer, options) {
      return parse(buffer, options || {});
    };
    exports.write = function(png, options) {
      return pack(png, options);
    };
  }
});

// node_modules/pngjs/lib/png.js
var require_png = __commonJS({
  "node_modules/pngjs/lib/png.js"(exports) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var Parser = require_parser_async();
    var Packer = require_packer_async();
    var PNGSync = require_png_sync();
    var PNG3 = exports.PNG = function(options) {
      Stream.call(this);
      options = options || {};
      this.width = options.width | 0;
      this.height = options.height | 0;
      this.data = this.width > 0 && this.height > 0 ? Buffer.alloc(4 * this.width * this.height) : null;
      if (options.fill && this.data) {
        this.data.fill(0);
      }
      this.gamma = 0;
      this.readable = this.writable = true;
      this._parser = new Parser(options);
      this._parser.on("error", this.emit.bind(this, "error"));
      this._parser.on("close", this._handleClose.bind(this));
      this._parser.on("metadata", this._metadata.bind(this));
      this._parser.on("gamma", this._gamma.bind(this));
      this._parser.on(
        "parsed",
        function(data) {
          this.data = data;
          this.emit("parsed", data);
        }.bind(this)
      );
      this._packer = new Packer(options);
      this._packer.on("data", this.emit.bind(this, "data"));
      this._packer.on("end", this.emit.bind(this, "end"));
      this._parser.on("close", this._handleClose.bind(this));
      this._packer.on("error", this.emit.bind(this, "error"));
    };
    util.inherits(PNG3, Stream);
    PNG3.sync = PNGSync;
    PNG3.prototype.pack = function() {
      if (!this.data || !this.data.length) {
        this.emit("error", "No data provided");
        return this;
      }
      process.nextTick(
        function() {
          this._packer.pack(this.data, this.width, this.height, this.gamma);
        }.bind(this)
      );
      return this;
    };
    PNG3.prototype.parse = function(data, callback) {
      if (callback) {
        let onParsed, onError;
        onParsed = function(parsedData) {
          this.removeListener("error", onError);
          this.data = parsedData;
          callback(null, this);
        }.bind(this);
        onError = function(err) {
          this.removeListener("parsed", onParsed);
          callback(err, null);
        }.bind(this);
        this.once("parsed", onParsed);
        this.once("error", onError);
      }
      this.end(data);
      return this;
    };
    PNG3.prototype.write = function(data) {
      this._parser.write(data);
      return true;
    };
    PNG3.prototype.end = function(data) {
      this._parser.end(data);
    };
    PNG3.prototype._metadata = function(metadata) {
      this.width = metadata.width;
      this.height = metadata.height;
      this.emit("metadata", metadata);
    };
    PNG3.prototype._gamma = function(gamma) {
      this.gamma = gamma;
    };
    PNG3.prototype._handleClose = function() {
      if (!this._parser.writable && !this._packer.readable) {
        this.emit("close");
      }
    };
    PNG3.bitblt = function(src, dst, srcX, srcY, width, height, deltaX, deltaY) {
      srcX |= 0;
      srcY |= 0;
      width |= 0;
      height |= 0;
      deltaX |= 0;
      deltaY |= 0;
      if (srcX > src.width || srcY > src.height || srcX + width > src.width || srcY + height > src.height) {
        throw new Error("bitblt reading outside image");
      }
      if (deltaX > dst.width || deltaY > dst.height || deltaX + width > dst.width || deltaY + height > dst.height) {
        throw new Error("bitblt writing outside image");
      }
      for (let y = 0; y < height; y++) {
        src.data.copy(
          dst.data,
          (deltaY + y) * dst.width + deltaX << 2,
          (srcY + y) * src.width + srcX << 2,
          (srcY + y) * src.width + srcX + width << 2
        );
      }
    };
    PNG3.prototype.bitblt = function(dst, srcX, srcY, width, height, deltaX, deltaY) {
      PNG3.bitblt(this, dst, srcX, srcY, width, height, deltaX, deltaY);
      return this;
    };
    PNG3.adjustGamma = function(src) {
      if (src.gamma) {
        for (let y = 0; y < src.height; y++) {
          for (let x = 0; x < src.width; x++) {
            let idx = src.width * y + x << 2;
            for (let i = 0; i < 3; i++) {
              let sample = src.data[idx + i] / 255;
              sample = Math.pow(sample, 1 / 2.2 / src.gamma);
              src.data[idx + i] = Math.round(sample * 255);
            }
          }
        }
        src.gamma = 0;
      }
    };
    PNG3.prototype.adjustGamma = function() {
      PNG3.adjustGamma(this);
    };
  }
});

// cli/mflow.mjs
import fs13 from "node:fs";
import path14 from "node:path";
import { parseArgs } from "node:util";

// cli/lib/kit.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
function findKit() {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (; ; ) {
    if (fs.existsSync(path.join(dir, "templates")) && fs.existsSync(path.join(dir, "viewer"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) throw new Error("Kh\xF4ng t\xECm th\u1EA5y th\u01B0 m\u1EE5c kit (templates/ v\xE0 viewer/).");
    dir = up;
  }
}
var KIT_DIR = findKit();
var IS_PLUGIN = fs.existsSync(path.join(KIT_DIR, ".claude-plugin", "plugin.json"));
var VIEWER_DIR = path.join(KIT_DIR, "viewer");
var TEMPLATES_DIR = path.join(KIT_DIR, "templates");
var SKILL_DIR = path.join(KIT_DIR, IS_PLUGIN ? "skills" : "skill", "meatro-flow");
var SDK_DIR = path.join(KIT_DIR, "sdk");

// cli/lib/project.mjs
var import_yaml = __toESM(require_dist(), 1);
import fs2 from "node:fs";
import path2 from "node:path";
import crypto from "node:crypto";
var ID_RE = /^[a-z][a-z0-9_]*$/;
var NOTE_STATUSES = ["open", "in_progress", "review", "done"];
var NOTE_TYPES = ["bug", "design", "copy", "question"];
var screenTag = (id) => `screen_${id}`;
var STATE_SEP = "@";
var stateId = (screen, state) => `${screen}${STATE_SEP}${state}`;
function declHash(s) {
  const pick = {
    requires: s.requires,
    deepLink: s.deepLink,
    ready: s.ready,
    timeout: s.timeout,
    shotIgnore: s.shotIgnore,
    from: s.from ?? null,
    steps: s.steps ?? null,
    actions: s.actions.map((a) => [a.id, a.to, a.steps ?? null])
  };
  return crypto.createHash("sha1").update(JSON.stringify(pick)).digest("hex").slice(0, 12);
}
function findProjectRoot(start = process.cwd()) {
  let dir = path2.resolve(start);
  for (; ; ) {
    if (fs2.existsSync(path2.join(dir, ".mflow", "screens.yaml"))) return dir;
    const parent = path2.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
function requireProject(dirOpt) {
  const root = findProjectRoot(dirOpt ?? process.cwd());
  if (!root) {
    throw new Error('Kh\xF4ng t\xECm th\u1EA5y .mflow/screens.yaml. Ch\u1EA1y "mflow init" trong th\u01B0 m\u1EE5c g\u1ED1c c\u1EE7a app tr\u01B0\u1EDBc.');
  }
  return loadProject(root);
}
var screensDirOf = (mflowDir) => path2.join(mflowDir, "screens");
function readScreenDefs(root, mflowDir, raw) {
  const defs = {}, issues = [];
  const rel = (f) => path2.relative(root, f);
  for (const [id, def] of Object.entries(raw.screens ?? {})) defs[id] = { def: def ?? {}, source: rel(path2.join(mflowDir, "screens.yaml")), folder: null };
  const dir = screensDirOf(mflowDir);
  const walk2 = (d, folder) => {
    let entries = [];
    try {
      entries = fs2.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path2.join(d, e.name);
      if (e.isDirectory()) {
        walk2(full, folder ? `${folder}/${e.name}` : e.name);
        continue;
      }
      if (!/\.ya?ml$/.test(e.name)) continue;
      const id = e.name.replace(/\.ya?ml$/, "");
      let def = readYaml(full);
      const keys = Object.keys(def);
      if (keys.length === 1 && keys[0] === id && def[id] && typeof def[id] === "object") def = def[id];
      if (defs[id]) {
        issues.push({ screen: id, message: `M\xE0n "${id}" khai b\xE1o hai l\u1EA7n: ${defs[id].source} v\xE0 ${rel(full)}.` });
        continue;
      }
      defs[id] = { def, source: rel(full), folder };
    }
  };
  walk2(dir, null);
  return { defs, issues };
}
function readYaml(file2) {
  if (!fs2.existsSync(file2)) return {};
  try {
    return import_yaml.default.parse(fs2.readFileSync(file2, "utf8")) ?? {};
  } catch (err) {
    throw new Error(`L\u1ED7i c\xFA ph\xE1p YAML trong ${file2}: ${err.message}`);
  }
}
function mockConfig(m) {
  if (!m) return null;
  const o = m === true ? {} : typeof m === "object" ? m : {};
  return {
    arg: typeof o.arg === "string" && o.arg ? o.arg : "api",
    port: Number.isInteger(o.port) && o.port > 0 ? o.port : 4010,
    base: typeof o.base === "string" && o.base ? o.base : "base",
    target: typeof o.target === "string" && o.target ? o.target : null,
    passthrough: o.passthrough === true,
    host: typeof o.host === "string" && o.host ? o.host : null
  };
}
function loadProject(root) {
  const mflowDir = path2.join(root, ".mflow");
  const screensFile = path2.join(mflowDir, "screens.yaml");
  const notesFile = path2.join(mflowDir, "notes.yaml");
  const raw = readYaml(screensFile);
  const app = raw.app ?? {};
  const subflows = {};
  for (const [name, value] of Object.entries(raw.subflows ?? {})) {
    const def = typeof value === "string" ? { file: value } : value ?? {};
    subflows[name] = {
      name,
      file: def.file ?? null,
      description: def.description ?? null,
      // keep: trạng thái còn sau khi mở lại app (đăng nhập) → mỗi máy chỉ chạy lần đầu của lượt.
      keep: def.keep === true,
      // seed: app tự nạp dữ liệu qua launch argument mflow_seed (SDK), không bấm UI. Chuỗi = tên seed khác tên subflow.
      seed: def.seed === true ? name : typeof def.seed === "string" && def.seed ? def.seed : null,
      // shell: lệnh chạy một lần mỗi lượt chụp trên máy chạy mflow (seed backend qua API, ...).
      shell: typeof def.shell === "string" && def.shell ? def.shell : null,
      // mock: bộ mock API (.mflow/mocks/<bộ>) dùng khi màn cần dữ liệu này. Chuỗi = tên bộ khác tên subflow.
      mock: def.mock === true ? name : typeof def.mock === "string" && def.mock ? def.mock : null
    };
  }
  const screens = {};
  const actionsOf = (list) => (Array.isArray(list) ? list : []).map((a) => ({
    id: a?.id,
    label: a?.label ?? a?.id,
    to: a?.to ?? null,
    steps: a?.steps ?? null
  }));
  const { defs, issues: loadIssues } = readScreenDefs(root, mflowDir, raw);
  for (const [id, { def: d, source, folder }] of Object.entries(defs)) {
    const def = d ?? {};
    const stateDefs = def.states && typeof def.states === "object" && !Array.isArray(def.states) ? def.states : {};
    screens[id] = {
      id,
      name: def.name ?? id,
      group: def.group ?? folder ?? null,
      // file trong thư mục con: tên thư mục là nhóm mặc định
      description: def.description ?? null,
      source,
      // file khai báo màn (và các trạng thái của nó)
      files: def.files ?? [],
      requires: def.requires ?? [],
      deepLink: def.deepLink ?? null,
      shotIgnore: def.shotIgnore ?? [],
      // Dữ liệu từ API: chờ phần tử này hiện (danh sách đã tải xong) rồi mới đi tiếp / chụp.
      ready: typeof def.ready === "string" && def.ready ? def.ready : null,
      timeout: Number(def.timeout) > 0 ? Number(def.timeout) : null,
      // ms chờ màn (và ready) hiện ra
      actions: actionsOf(def.actions),
      tag: screenTag(id),
      defaultState: typeof def.defaultState === "string" && def.defaultState ? def.defaultState : null,
      // tên trạng thái của ảnh chính
      // Trạng thái của màn (trống / có dữ liệu / đang lọc...): mỗi trạng thái là một "màn" riêng id <màn>@<tên>,
      // chụp ảnh, ghi task, so phiên bản như màn thường. Ảnh của chính màn là trạng thái mặc định.
      parent: null,
      state: null,
      states: Object.keys(stateDefs).map((k) => stateId(id, k))
    };
    const parent = screens[id];
    for (const [k, v] of Object.entries(stateDefs)) {
      const st = v ?? {};
      screens[stateId(id, k)] = {
        id: stateId(id, k),
        name: `${parent.name} \xB7 ${st.name ?? k}`,
        stateName: st.name ?? k,
        group: parent.group,
        description: st.description ?? null,
        source: parent.source,
        files: [.../* @__PURE__ */ new Set([...parent.files, ...st.files ?? []])],
        // requires riêng của trạng thái (requires của màn cha đã nằm trên đường đi).
        requires: st.requires ?? [],
        deepLink: null,
        shotIgnore: [...parent.shotIgnore, ...st.shotIgnore ?? []],
        // ready KHÔNG kế thừa: trạng thái trống không có ô danh sách mà màn cha chờ.
        ready: typeof st.ready === "string" && st.ready ? st.ready : null,
        timeout: Number(st.timeout) > 0 ? Number(st.timeout) : parent.timeout,
        actions: actionsOf(st.actions),
        tag: parent.tag,
        // cùng view gốc với màn cha
        parent: id,
        state: k,
        // Vào trạng thái: từ màn cha (hoặc từ trạng thái `from`), chạy `steps` (bấm tab, mở bộ lọc...).
        from: typeof st.from === "string" && st.from ? st.from : null,
        steps: Array.isArray(st.steps) ? st.steps : [],
        states: []
      };
    }
  }
  return {
    root,
    mflowDir,
    screensFile,
    screensDir: screensDirOf(mflowDir),
    loadIssues,
    notesFile,
    shotsDir: path2.join(mflowDir, "shots"),
    generatedDir: path2.join(mflowDir, "generated"),
    app: {
      id: app.id ?? null,
      name: app.name ?? app.id ?? path2.basename(root),
      platform: app.platform ?? "android",
      root: app.root ?? null,
      clearState: app.clearState ?? true,
      shotIgnore: app.shotIgnore ?? null,
      shotThreshold: app.shotThreshold ?? null,
      keepVersions: app.keepVersions ?? null,
      keepRunArtifacts: Number.isInteger(app.keepRunArtifacts) && app.keepRunArtifacts >= 0 ? app.keepRunArtifacts : null,
      // số lượt giữ output Maestro của màn lỗi
      keepRuns: Number.isInteger(app.keepRuns) && app.keepRuns > 0 ? app.keepRuns : null,
      // số lượt chạy (R-*.json) giữ lại, mặc định 50
      build: app.build ?? null,
      url: app.url ?? null,
      timeout: Number(app.timeout) > 0 ? Number(app.timeout) : null,
      // ms chờ mỗi màn, mặc định của Maestro nếu bỏ trống
      retries: Number.isInteger(app.retries) && app.retries >= 0 ? app.retries : 1,
      // chạy lại flow lỗi (API chập chờn)
      launchArgs: app.launchArgs && typeof app.launchArgs === "object" ? app.launchArgs : null,
      // truyền vào mọi launchApp
      // Web: cỡ cửa sổ trình duyệt khi chụp, "1280x800" (mặc định của Maestro 1024x768).
      screenSize: typeof app.screenSize === "string" && /^\d+x\d+$/.test(app.screenSize) ? app.screenSize : null,
      mock: mockConfig(app.mock)
    },
    subflows,
    screens,
    notes: readYaml(notesFile).notes ?? []
  };
}
function saveNotes(project, notes) {
  const header = `# Ghi ch\xFA v\xE0 task theo m\xE0n h\xECnh. S\u1EEDa \u0111\u01B0\u1EE3c b\u1EB1ng tay, b\u1EB1ng "mflow note" ho\u1EB7c tr\xEAn viewer.
# status: ${NOTE_STATUSES.join(" | ")} \xB7 type: ${NOTE_TYPES.join(" | ")}
`;
  fs2.writeFileSync(project.notesFile, header + import_yaml.default.stringify({ notes }), "utf8");
  project.notes = notes;
}
function nextNoteId(notes) {
  const max = notes.reduce((m, n) => {
    const k = /^N-(\d+)$/.exec(n.id ?? "");
    return k ? Math.max(m, Number(k[1])) : m;
  }, 0);
  return `N-${max + 1}`;
}
function parseRegion(input) {
  if (input === void 0 || input === null || input === "") return null;
  const parts = typeof input === "string" ? input.split(",").map(Number) : [input.x, input.y, input.w, input.h].map(Number);
  const [x, y, w, h] = parts;
  const ok = parts.length === 4 && parts.every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.0001 && y + h <= 1.0001;
  if (!ok) throw new Error("region ph\u1EA3i l\xE0 x,y,w,h trong kho\u1EA3ng 0..1, v\xED d\u1EE5 0.1,0.6,0.8,0.1");
  const r = (v) => Math.round(v * 1e4) / 1e4;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}
function addNote(project, { screen, text, element, type, author, region }) {
  if (!project.screens[screen]) throw new Error(`Kh\xF4ng c\xF3 m\xE0n h\xECnh "${screen}" trong screens.yaml.`);
  if (!text || !String(text).trim()) throw new Error("Ghi ch\xFA c\u1EA7n c\xF3 n\u1ED9i dung.");
  const t = type ?? "bug";
  if (!NOTE_TYPES.includes(t)) throw new Error(`type ph\u1EA3i l\xE0 m\u1ED9t trong: ${NOTE_TYPES.join(", ")}`);
  const reg = parseRegion(region);
  const snapshot = readSnapshots(project)[screen];
  const note = {
    id: nextNoteId(project.notes),
    screen,
    ...element ? { element } : {},
    ...reg ? { region: reg, ...snapshot ? { shot: snapshot.hash.slice(0, 8) } : {} } : {},
    type: t,
    status: "open",
    text: String(text).trim(),
    author: author || process.env.USER || "unknown",
    created: (/* @__PURE__ */ new Date()).toISOString().slice(0, 19) + "Z"
  };
  saveNotes(project, [...project.notes, note]);
  return note;
}
function updateNote(project, id, patch = {}) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Kh\xF4ng c\xF3 ghi ch\xFA ${id}.`);
  if ("text" in patch) {
    if (!patch.text || !String(patch.text).trim()) throw new Error("Ghi ch\xFA c\u1EA7n c\xF3 n\u1ED9i dung.");
    note.text = String(patch.text).trim();
  }
  if ("type" in patch) {
    if (!NOTE_TYPES.includes(patch.type)) throw new Error(`type ph\u1EA3i l\xE0 m\u1ED9t trong: ${NOTE_TYPES.join(", ")}`);
    note.type = patch.type;
  }
  if ("status" in patch) {
    if (!NOTE_STATUSES.includes(patch.status)) throw new Error(`status ph\u1EA3i l\xE0 m\u1ED9t trong: ${NOTE_STATUSES.join(", ")}`);
    note.status = patch.status;
  }
  if ("element" in patch) {
    if (patch.element) note.element = patch.element;
    else delete note.element;
  }
  if ("region" in patch) {
    const reg = parseRegion(patch.region);
    if (reg) {
      note.region = reg;
      const snap = readSnapshots(project)[note.screen];
      if (snap) note.shot = snap.hash.slice(0, 8);
      else delete note.shot;
    } else {
      delete note.region;
      delete note.shot;
    }
  }
  note.updated = (/* @__PURE__ */ new Date()).toISOString().slice(0, 19) + "Z";
  saveNotes(project, project.notes);
  return note;
}
function deleteNote(project, id) {
  const idx = project.notes.findIndex((n) => n.id === id);
  if (idx < 0) throw new Error(`Kh\xF4ng c\xF3 ghi ch\xFA ${id}.`);
  const [removed] = project.notes.splice(idx, 1);
  saveNotes(project, project.notes);
  return removed;
}
function setNoteStatus(project, id, status) {
  if (!NOTE_STATUSES.includes(status)) throw new Error(`status ph\u1EA3i l\xE0 m\u1ED9t trong: ${NOTE_STATUSES.join(", ")}`);
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Kh\xF4ng c\xF3 ghi ch\xFA ${id}.`);
  note.status = status;
  note.updated = (/* @__PURE__ */ new Date()).toISOString().slice(0, 19) + "Z";
  saveNotes(project, project.notes);
  return note;
}
function readSnapshots(project) {
  const file2 = path2.join(project.shotsDir, "index.json");
  if (!fs2.existsSync(file2)) return {};
  return JSON.parse(fs2.readFileSync(file2, "utf8"));
}
function writeSnapshots(project, data) {
  fs2.mkdirSync(project.shotsDir, { recursive: true });
  fs2.writeFileSync(path2.join(project.shotsDir, "index.json"), JSON.stringify(data, null, 2) + "\n");
}

// cli/lib/registry.mjs
import fs3 from "node:fs";
import os from "node:os";
import path3 from "node:path";
import crypto2 from "node:crypto";
var configDir = () => process.env.MFLOW_CONFIG_DIR || path3.join(process.env.XDG_CONFIG_HOME || path3.join(os.homedir(), ".config"), "meatro-flow");
var file = () => path3.join(configDir(), "projects.json");
function read() {
  try {
    const data = JSON.parse(fs3.readFileSync(file(), "utf8"));
    return Array.isArray(data.projects) ? data.projects : [];
  } catch {
    return [];
  }
}
function write(projects) {
  fs3.mkdirSync(configDir(), { recursive: true });
  fs3.writeFileSync(file(), JSON.stringify({ projects }, null, 2) + "\n");
}
var slug = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
var idFor = (root) => `${slug(path3.basename(root))}-${crypto2.createHash("sha1").update(root).digest("hex").slice(0, 4)}`;
function listProjects() {
  return read().map((p) => ({ ...p, missing: !fs3.existsSync(path3.join(p.root, ".mflow", "screens.yaml")) }));
}
var getProject = (id) => read().find((p) => p.id === id) ?? null;
function addProject(dir) {
  const root = findProjectRoot(path3.resolve(dir));
  if (!root) throw new Error(`Kh\xF4ng th\u1EA5y .mflow/screens.yaml trong ${path3.resolve(dir)} hay th\u01B0 m\u1EE5c cha. Ch\u1EA1y "mflow init" \u1EDF app \u0111\xF3 tr\u01B0\u1EDBc.`);
  const name = (() => {
    try {
      return loadProject(root).app.name;
    } catch {
      return path3.basename(root);
    }
  })();
  const list = read();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let p = list.find((x) => x.root === root);
  if (p) Object.assign(p, { name, openedAt: now });
  else list.push(p = { id: idFor(root), name, root, addedAt: now, openedAt: now });
  write(list);
  return p;
}
function removeProject(idOrDir) {
  const list = read();
  const abs = path3.resolve(idOrDir);
  const p = list.find((x) => x.id === idOrDir || x.root === abs);
  if (!p) throw new Error(`Kh\xF4ng c\xF3 project ${idOrDir} trong danh s\xE1ch.`);
  write(list.filter((x) => x !== p));
  return p;
}

// cli/lib/path.mjs
var import_yaml2 = __toESM(require_dist(), 1);
import path5 from "node:path";

// cli/lib/mock.mjs
import fs4 from "node:fs";
import http from "node:http";
import path4 from "node:path";
import crypto3 from "node:crypto";
import { execFileSync } from "node:child_process";
var MOCK_PREFIX = "/_mflow/";
var mocksDir = (project) => path4.join(project.mflowDir, "mocks");
var setDir = (project, name) => path4.join(mocksDir(project), name);
function mockSets(project, reqs) {
  const m = project.app.mock;
  if (!m) return [];
  const sets = [];
  if (m.base && fs4.existsSync(setDir(project, m.base))) sets.push(m.base);
  for (const r of reqs) {
    const name = project.subflows[r]?.mock;
    if (name && !sets.includes(name)) sets.push(name);
  }
  return sets;
}
var mockKey = (sets) => sets.length ? sets.join("+") : "_";
function fixtureFile(method, apiPath, query = {}) {
  const slug2 = apiPath.replace(/^\/+|\/+$/g, "").replace(/[^\w.@-]+/g, "__") || "root";
  const q = Object.keys(query).length ? `@${crypto3.createHash("sha1").update(new URLSearchParams(query).toString()).digest("hex").slice(0, 6)}` : "";
  return `${method.toUpperCase()} ${slug2}${q}.json`;
}
function loadSet(project, name) {
  const dir = setDir(project, name);
  if (!fs4.existsSync(dir)) return [];
  const out = [];
  for (const f of fs4.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const file2 = path4.join(dir, f);
    let fx;
    try {
      fx = JSON.parse(fs4.readFileSync(file2, "utf8"));
    } catch (e) {
      throw new Error(`Mock l\u1ED7i JSON: ${path4.relative(project.root, file2)}: ${e.message}`);
    }
    if (!fx.path) continue;
    out.push({ ...fx, method: String(fx.method ?? "GET").toUpperCase(), set: name, file: path4.relative(project.root, file2), re: pathRe(fx.path) });
  }
  return out;
}
function pathRe(p) {
  const src = p.split("/").map((seg) => seg === "*" ? ".*" : seg.startsWith(":") ? "[^/]+" : seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("/");
  return new RegExp(`^${src}/?$`);
}
function findFixture(fixtures, method, apiPath, query) {
  let best = null, bestScore = -1;
  fixtures.forEach((fx, i) => {
    if (fx.method !== method || !fx.re.test(apiPath)) return;
    const q = fx.query ?? {};
    if (!Object.entries(q).every(([k, v]) => String(query[k]) === String(v))) return;
    const score = i * 1e3 + (fx.path.includes(":") || fx.path.includes("*") ? 0 : 500) + Object.keys(q).length;
    if (score > bestScore) {
      best = fx;
      bestScore = score;
    }
  });
  return best;
}
var cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "*"
};
async function readAll(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}
function bodyOf(fx) {
  if (fx.base64 !== void 0) return [Buffer.from(fx.base64, "base64"), "application/octet-stream"];
  if (fx.text !== void 0) return [Buffer.from(String(fx.text)), "text/plain; charset=utf-8"];
  if (fx.body === void 0) return [Buffer.alloc(0), null];
  return [Buffer.from(JSON.stringify(fx.body)), "application/json; charset=utf-8"];
}
function toFixture(method, apiPath, query, status, headers, buf) {
  const type = String(headers["content-type"] ?? "");
  const fx = { method, path: apiPath, ...Object.keys(query).length ? { query } : {}, status };
  if (/json/.test(type)) {
    try {
      fx.body = JSON.parse(buf.toString("utf8") || "null");
    } catch {
      fx.text = buf.toString("utf8");
    }
  } else if (/^text\/|xml|javascript/.test(type)) fx.text = buf.toString("utf8");
  else if (buf.length) fx.base64 = buf.toString("base64");
  if (type && !/json/.test(type)) fx.headers = { "content-type": type };
  return fx;
}
function startMockServer(project, { port = 4010, target = null, passthrough = false, log = () => {
} } = {}) {
  const misses = [], recorded = [];
  const calls = [];
  let hits = 0;
  const fixturesFor = (sets) => sets.flatMap((s) => loadSet(project, s));
  const forward = async (req, apiPath, search, body) => {
    const url = target.replace(/\/+$/, "") + apiPath + search;
    const headers = { ...req.headers };
    delete headers.host;
    delete headers.origin;
    delete headers.referer;
    delete headers["accept-encoding"];
    const res = await fetch(url, { method: req.method, headers, body: ["GET", "HEAD"].includes(req.method) ? void 0 : body, redirect: "manual" });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()), buf };
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    if (!url.pathname.startsWith(MOCK_PREFIX)) {
      res.writeHead(404, cors);
      return res.end("mflow mock");
    }
    const rest = url.pathname.slice(MOCK_PREFIX.length);
    const slash = rest.indexOf("/");
    const [key, tag = null] = decodeURIComponent(slash < 0 ? rest : rest.slice(0, slash)).split("!");
    const at = Date.now();
    const apiPath = slash < 0 ? "/" : rest.slice(slash);
    const query = Object.fromEntries(url.searchParams.entries());
    const method = req.method.toUpperCase();
    try {
      const body = await readAll(req);
      if (key.startsWith("rec~")) {
        const set = key.slice(4);
        if (!target) throw new Error("Ghi mock c\u1EA7n app.mock.target (\u0111\u1ECBa ch\u1EC9 API th\u1EADt) ho\u1EB7c --target.");
        const r = await forward(req, apiPath, url.search, body);
        const fx2 = toFixture(method, apiPath, query, r.status, r.headers, r.buf);
        const file2 = path4.join(setDir(project, set), fixtureFile(method, apiPath, query));
        fs4.mkdirSync(path4.dirname(file2), { recursive: true });
        fs4.writeFileSync(file2, JSON.stringify(fx2, null, 2) + "\n");
        recorded.push({ set, method, path: apiPath, file: path4.relative(project.root, file2) });
        log(`\u25CF ghi ${method} ${apiPath}${url.search} \u2192 ${path4.relative(project.root, file2)}`);
        res.writeHead(r.status, { ...cors, "content-type": r.headers["content-type"] ?? "application/octet-stream" });
        return res.end(r.buf);
      }
      const sets = key === "_" ? [] : key.split("+");
      const fx = findFixture(fixturesFor(sets), method, apiPath, query);
      if (tag) calls.push({ tag, method, path: apiPath, mock: fx?.file ?? null, status: fx ? fx.status ?? 200 : null, at });
      if (fx) {
        hits++;
        if (fx.delay) await new Promise((r) => setTimeout(r, Number(fx.delay)));
        const [buf, type] = bodyOf(fx);
        res.writeHead(fx.status ?? 200, { ...cors, ...type ? { "content-type": type } : {}, ...fx.headers ?? {} });
        return res.end(buf);
      }
      if (passthrough && target) {
        const r = await forward(req, apiPath, url.search, body);
        res.writeHead(r.status, { ...cors, "content-type": r.headers["content-type"] ?? "application/octet-stream" });
        return res.end(r.buf);
      }
      const miss = { key, tag, method, path: apiPath, query, suggest: path4.join(".mflow", "mocks", sets.at(-1) ?? project.app.mock?.base ?? "base", fixtureFile(method, apiPath, query)) };
      if (!misses.some((m) => m.key === key && m.method === method && m.path === apiPath)) {
        misses.push(miss);
        log(`\u26A0 Thi\u1EBFu mock ${method} ${apiPath} (b\u1ED9 ${sets.join("+") || "kh\xF4ng c\xF3"}) \u2192 th\xEAm ${miss.suggest}`);
      }
      res.writeHead(404, { ...cors, "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: `mflow mock: kh\xF4ng c\xF3 ${method} ${apiPath} trong ${sets.join("+") || "(kh\xF4ng b\u1ED9 n\xE0o)"}` }));
    } catch (e) {
      log(`\u2717 mock ${method} ${apiPath}: ${e.message}`);
      res.writeHead(502, { ...cors, "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: e.message }));
    }
  });
  return new Promise((resolve, reject) => {
    const ready = () => {
      const actual = server.address().port;
      resolve({
        port: actual,
        url: (host, key) => `http://${host}:${actual}${MOCK_PREFIX}${encodeURIComponent(key).replace(/%2B/g, "+")}`,
        close: () => new Promise((r) => server.close(() => r())),
        misses,
        recorded,
        calls,
        get hits() {
          return hits;
        }
      });
    };
    server.once("error", (e) => {
      if (e.code !== "EADDRINUSE" || port === 0) return reject(e);
      server.listen(0, "127.0.0.1", ready);
    });
    server.listen(port, "127.0.0.1", ready);
  });
}
function mockHost(project, port, devices = [null]) {
  if (project.app.mock?.host) return { host: project.app.mock.host, cleanup: () => {
  } };
  if (project.app.platform !== "android") return { host: "localhost", cleanup: () => {
  } };
  const done = [];
  for (const d of devices) {
    try {
      execFileSync("adb", [...d ? ["-s", d] : [], "reverse", `tcp:${port}`, `tcp:${port}`], { stdio: "ignore" });
      done.push(d);
    } catch {
    }
  }
  if (done.length !== devices.length) return { host: "10.0.2.2", cleanup: () => {
  } };
  return {
    host: "localhost",
    cleanup: () => {
      for (const d of done) {
        try {
          execFileSync("adb", [...d ? ["-s", d] : [], "reverse", "--remove", `tcp:${port}`], { stdio: "ignore" });
        } catch {
        }
      }
    }
  };
}
function listMocks(project) {
  const dir = mocksDir(project);
  if (!fs4.existsSync(dir)) return [];
  return fs4.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => ({
    set: e.name,
    routes: loadSet(project, e.name).map((f) => ({ method: f.method, path: f.path, query: f.query ?? null, status: f.status ?? 200, file: f.file })),
    usedBy: Object.values(project.subflows).filter((s) => s.mock === e.name).map((s) => s.name)
  }));
}

// cli/lib/path.mjs
function stateEdges(project, id) {
  const s = project.screens[id];
  if (!s) return [];
  const base = project.screens[s.parent ?? id];
  return base.states.map((sid) => project.screens[sid]).filter((st) => st && (st.from ?? null) === (s.state ?? null) && st.id !== id).map((st) => ({ id: `@${st.state}`, label: st.stateName, to: st.id, steps: st.steps ?? [], state: true }));
}
function findPath(project, target) {
  const { screens, app } = project;
  if (!screens[target]) throw new Error(`Kh\xF4ng c\xF3 m\xE0n h\xECnh "${target}" trong b\u1EA3n \u0111\u1ED3 m\xE0n h\xECnh (.mflow/screens/).`);
  const prev = /* @__PURE__ */ new Map();
  const queue = [];
  const visit = (id, info) => {
    if (!screens[id] || prev.has(id)) return;
    prev.set(id, info);
    queue.push(id);
  };
  if (app.root) visit(app.root, { kind: "launch" });
  for (const s of Object.values(screens)) if (s.deepLink) visit(s.id, { kind: "deeplink" });
  while (queue.length) {
    const cur = queue.shift();
    if (cur === target) break;
    for (const action of [...screens[cur].actions, ...stateEdges(project, cur)]) {
      if (action.to) visit(action.to, { kind: "action", from: cur, action });
    }
  }
  if (!prev.has(target)) return null;
  const hops = [];
  let node = target;
  for (; ; ) {
    const info = prev.get(node);
    if (info.kind !== "action") return { start: { kind: info.kind, screen: node }, hops };
    hops.unshift({ from: info.from, action: info.action, to: node });
    node = info.from;
  }
}
function screensOnPath(p) {
  return [p.start.screen, ...p.hops.map((h) => h.to)];
}
function webUrl(base, args = {}) {
  const u = new URL(base);
  if (Object.keys(args).length) u.searchParams.set("mflow", "1");
  for (const [k, v] of Object.entries(args)) u.searchParams.set(k, String(v));
  return u.toString();
}
var resolveDeepLink = (app, link) => app.platform === "web" && link && !/^[a-z][a-z0-9+.-]*:/i.test(link) ? new URL(link, app.url).toString() : link;
function requiresOnPath(project, p) {
  const out = [];
  for (const id of screensOnPath(p)) {
    for (const r of project.screens[id].requires) if (!out.includes(r)) out.push(r);
  }
  return out;
}
var subflowKind = (sf) => sf?.shell ? "shell" : sf?.seed ? "seed" : sf?.mock ? "mock" : "ui";
var mockUrl = (project, p, base, tag = null) => `${base ?? `http://localhost:${project.app.mock.port}`}${MOCK_PREFIX}${mockKey(mockSets(project, requiresOnPath(project, p)))}${tag ? `!${tag}` : ""}`;
function sessionKey(project, p) {
  const reqs = requiresOnPath(project, p).filter((r) => !["shell", "mock"].includes(subflowKind(project.subflows[r])));
  if (!reqs.length || !reqs.every((r) => subflowKind(project.subflows[r]) === "ui" && project.subflows[r].keep)) return null;
  return reqs.slice().sort().join(",");
}
var shellSubflows = (project, paths) => [...new Set(paths.flatMap((p) => requiresOnPath(project, p)))].filter((r) => subflowKind(project.subflows[r]) === "shell");
function describePath(project, p) {
  const { screens } = project;
  const parts = [];
  if (p.start.kind === "deeplink") parts.push({ type: "deeplink", url: screens[p.start.screen].deepLink });
  else parts.push({ type: "launch" });
  parts.push({ type: "screen", id: p.start.screen, name: screens[p.start.screen].name });
  for (const h of p.hops) {
    if (h.action.state) parts.push({ type: "state", id: h.to, label: h.action.label, steps: h.action.steps.length });
    else parts.push({ type: "tap", id: h.action.id, label: h.action.label, custom: Boolean(h.action.steps) });
    parts.push({ type: "screen", id: h.to, name: screens[h.to].name });
  }
  return { requires: requiresOnPath(project, p), parts };
}
function pathToText(project, p) {
  const d = describePath(project, p);
  const text = d.parts.map((x) => {
    if (x.type === "launch") return "M\u1EDF app";
    if (x.type === "deeplink") return `M\u1EDF deep link ${x.url}`;
    if (x.type === "screen") return `${x.name} (${x.id})`;
    if (x.type === "state") return x.steps ? `v\xE0o tr\u1EA1ng th\xE1i "${x.label}"` : `tr\u1EA1ng th\xE1i "${x.label}"`;
    return `b\u1EA5m "${x.label}" [${x.id}]`;
  }).join(" \u2192 ");
  return d.requires.length ? `[ch\u1EA1y tr\u01B0\u1EDBc: ${d.requires.join(", ")}] ${text}` : text;
}
function buildFlow(project, p, { screenshot = null, shots = {}, name = null, continueSession = false, mockBase = null, mockTag = null } = {}) {
  const { screens, app, subflows } = project;
  const web = app.platform === "web";
  if (!web && !app.id) throw new Error("Thi\u1EBFu app.id trong screens.yaml.");
  if (web && !app.url) throw new Error("App web c\u1EA7n app.url trong screens.yaml.");
  const target = screensOnPath(p).at(-1);
  const at = { ...shots, ...screenshot ? { [target]: screenshot } : {} };
  const snap = (id) => at[id] ? [{ takeScreenshot: at[id] }] : [];
  const steps = [];
  const reqs = requiresOnPath(project, p);
  for (const sub of reqs) if (!subflows[sub]) throw new Error(`M\xE0n h\xECnh c\u1EA7n subflow "${sub}" nh\u01B0ng subflows.${sub} ch\u01B0a \u0111\u01B0\u1EE3c khai b\xE1o.`);
  const seeds = reqs.filter((r) => subflowKind(subflows[r]) === "seed").map((r) => subflows[r].seed);
  const launch = {};
  if (app.clearState && !continueSession) launch.clearState = true;
  const args = {
    ...app.launchArgs ?? {},
    ...seeds.length ? { mflow_seed: seeds.join(",") } : {},
    ...app.mock ? { [app.mock.arg]: mockUrl(project, p, mockBase, mockTag) } : {}
  };
  if (Object.keys(args).length && !web) launch.arguments = args;
  steps.push(Object.keys(launch).length ? { launchApp: launch } : "launchApp");
  for (const sub of reqs) {
    const sf = subflows[sub];
    if (subflowKind(sf) !== "ui" || continueSession && sf.keep) continue;
    if (!sf.file) throw new Error(`subflows.${sub} c\u1EA7n file, seed ho\u1EB7c shell.`);
    steps.push({ runFlow: path5.resolve(project.mflowDir, sf.file) });
  }
  const arrive = (id, next, via = null) => {
    const s = screens[id], t = s.timeout ?? app.timeout;
    const wait = (el) => t ? { extendedWaitUntil: { visible: { id: el }, timeout: t } } : { assertVisible: { id: el } };
    const skipReady = next?.action.state && !at[id];
    const sameView = via?.state && !via.steps?.length;
    return [...sameView ? [] : [wait(s.tag ?? screenTag(id))], ...s.ready && !skipReady ? [wait(s.ready)] : []];
  };
  if (p.start.kind === "deeplink") steps.push({ openLink: resolveDeepLink(app, screens[p.start.screen].deepLink) });
  steps.push(...arrive(p.start.screen, p.hops[0]), ...snap(p.start.screen));
  p.hops.forEach((h, i) => {
    if (h.action.steps) steps.push(...h.action.steps);
    else steps.push({ tapOn: { id: h.action.id } });
    steps.push(...arrive(h.to, p.hops[i + 1], h.action), ...snap(h.to));
  });
  const head = [web ? `url: ${webUrl(app.url, args)}` : `appId: ${app.id}`, ...name ? [`name: ${name}`] : []].join("\n");
  return `# Sinh t\u1EF1 \u0111\u1ED9ng b\u1EDFi mflow cho m\xE0n "${target}". Kh\xF4ng s\u1EEDa tay: s\u1EEDa khai b\xE1o m\xE0n trong .mflow/screens/ r\u1ED3i ch\u1EA1y l\u1EA1i.
${head}
---
` + import_yaml2.default.stringify(steps);
}
var pathKey = (p) => [p.start.kind, p.start.screen, ...p.hops.map((h) => `${h.action.id}>${h.to}`)].join("|");
function planFlows(project, ids) {
  const paths = {}, skipped = [];
  for (const id of [...new Set(ids)]) {
    try {
      const p = findPath(project, id);
      if (p) paths[id] = p;
      else skipped.push({ screen: id, error: `M\xE0n "${id}" kh\xF4ng c\xF3 \u0111\u01B0\u1EDDng v\xE0o. Th\xEAm action tr\u1ECF t\u1EDBi n\xF3 ho\u1EB7c deepLink trong khai b\xE1o m\xE0n.` });
    } catch (e) {
      skipped.push({ screen: id, error: e.message });
    }
  }
  const req = (p) => requiresOnPath(project, p).slice().sort().join(",");
  const order = Object.keys(paths).sort((a, b) => paths[b].hops.length - paths[a].hops.length);
  const covered = /* @__PURE__ */ new Set();
  const flows = [];
  for (const id of order) {
    if (covered.has(id)) continue;
    const p = paths[id];
    const full = pathKey(p), r = req(p);
    const screens = screensOnPath(p).filter((y) => {
      if (y === id) return true;
      const q = paths[y];
      return q && !covered.has(y) && full.startsWith(pathKey(q) + "|") && req(q) === r;
    });
    screens.forEach((y) => covered.add(y));
    flows.push({ target: id, path: p, screens });
  }
  return { flows, skipped };
}

// cli/lib/validate.mjs
import fs5 from "node:fs";
import path6 from "node:path";
var escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function validate(project, { code = false } = {}) {
  const issues = [];
  const err = (message, screen = null) => issues.push({ level: "error", screen, message });
  const warn = (message, screen = null) => issues.push({ level: "warn", screen, message });
  const { app, screens, subflows } = project;
  for (const i of project.loadIssues ?? []) err(i.message, i.screen);
  if (app.platform === "web") {
    if (!app.url) err("App web c\u1EA7n app.url (trang m\u1EDF \u0111\u1EA7u ti\xEAn).");
    else {
      try {
        new URL(app.url);
      } catch {
        err(`app.url "${app.url}" kh\xF4ng ph\u1EA3i URL \u0111\u1EA7y \u0111\u1EE7 (vd http://localhost:5173).`);
      }
    }
  } else if (!app.id) err("Thi\u1EBFu app.id (applicationId c\u1EE7a Android ho\u1EB7c bundle id c\u1EE7a iOS).");
  if (!["android", "ios", "web"].includes(app.platform)) err(`app.platform ph\u1EA3i l\xE0 android, ios ho\u1EB7c web, \u0111ang l\xE0 "${app.platform}".`);
  if (!app.root) err("Thi\u1EBFu app.root (m\xE0n h\xECnh hi\u1EC7n ra \u0111\u1EA7u ti\xEAn sau khi m\u1EDF app).");
  else if (!screens[app.root]) err(`app.root = "${app.root}" kh\xF4ng c\xF3 trong screens.`);
  for (const [name, sf] of Object.entries(subflows)) {
    if (sf.file && !fs5.existsSync(path6.resolve(project.mflowDir, sf.file))) err(`subflows.${name}: kh\xF4ng th\u1EA5y file ${sf.file}.`);
    if (!sf.file && !sf.seed && !sf.shell && !sf.mock) err(`subflows.${name} c\u1EA7n file (flow Maestro), seed (app t\u1EF1 n\u1EA1p qua SDK), mock (b\u1ED9 mock API) ho\u1EB7c shell (l\u1EC7nh ch\u1EA1y m\u1ED9t l\u1EA7n).`);
    if (sf.mock) {
      if (!app.mock) err(`subflows.${name}: mock c\u1EA7n b\u1EADt app.mock trong screens.yaml.`);
      else if (!fs5.existsSync(setDir(project, sf.mock))) warn(`subflows.${name}: ch\u01B0a c\xF3 b\u1ED9 mock .mflow/mocks/${sf.mock}/ (vi\u1EBFt file JSON theo code g\u1ECDi API, ho\u1EB7c mflow mock record ${sf.mock}).`);
    }
    if (sf.keep && (sf.seed || sf.shell)) warn(`subflows.${name}: keep ch\u1EC9 c\xF3 t\xE1c d\u1EE5ng v\u1EDBi subflow ch\u1EA1y b\u1EB1ng file.`);
    if (sf.seed && sf.shell) warn(`subflows.${name}: c\xF3 c\u1EA3 seed v\xE0 shell, ch\u1EC9 d\xF9ng shell.`);
  }
  if (app.mock) {
    const dir = path6.join(project.mflowDir, "mocks");
    for (const set of fs5.existsSync(dir) ? fs5.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []) {
      try {
        for (const fx of loadSet(project, set)) {
          if (!fx.path.startsWith("/")) err(`${fx.file}: path ph\u1EA3i b\u1EAFt \u0111\u1EA7u b\u1EB1ng / (\u0111\u01B0\u1EDDng d\u1EABn API, kh\xF4ng g\u1ED3m host).`);
          if (fx.status !== void 0 && !Number.isInteger(fx.status)) err(`${fx.file}: status ph\u1EA3i l\xE0 s\u1ED1.`);
        }
        const bad = fs5.readdirSync(setDir(project, set)).filter((f) => f.endsWith(".json")).filter((f) => {
          try {
            return !JSON.parse(fs5.readFileSync(path6.join(setDir(project, set), f), "utf8")).path;
          } catch {
            return false;
          }
        });
        for (const f of bad) err(`.mflow/mocks/${set}/${f}: thi\u1EBFu path.`);
      } catch (e) {
        err(e.message);
      }
    }
    if (!fs5.existsSync(setDir(project, app.mock.base))) warn(`Ch\u01B0a c\xF3 b\u1ED9 mock n\u1EC1n .mflow/mocks/${app.mock.base}/: l\xFAc ch\u1EE5p API n\xE0o c\u0169ng b\xE1o thi\u1EBFu mock.`);
  }
  for (const s of Object.values(screens)) {
    if (s.parent) {
      if (!ID_RE.test(s.state)) err(`T\xEAn tr\u1EA1ng th\xE1i "${s.state}" ph\u1EA3i l\xE0 snake_case ch\u1EEF th\u01B0\u1EDDng.`, s.id);
      const sibling = s.from && screens[`${s.parent}@${s.from}`];
      if (s.from && !sibling) err(`Tr\u1EA1ng th\xE1i from: "${s.from}" kh\xF4ng c\xF3 trong states c\u1EE7a m\xE0n ${s.parent}.`, s.id);
      if (!s.requires.length && !s.steps.length && !s.from) {
        warn("Tr\u1EA1ng th\xE1i gi\u1ED1ng h\u1EC7t m\xE0n m\u1EB7c \u0111\u1ECBnh: th\xEAm requires (d\u1EEF li\u1EC7u kh\xE1c, vd. seed gi\u1ECF tr\u1ED1ng) ho\u1EB7c steps (thao t\xE1c tr\xEAn m\xE0n, vd. m\u1EDF b\u1ED9 l\u1ECDc).", s.id);
      }
      if (!Array.isArray(s.steps)) err("steps c\u1EE7a tr\u1EA1ng th\xE1i ph\u1EA3i l\xE0 danh s\xE1ch l\u1EC7nh Maestro.", s.id);
    } else if (!ID_RE.test(s.id)) err(`Id m\xE0n h\xECnh "${s.id}" ph\u1EA3i l\xE0 snake_case ch\u1EEF th\u01B0\u1EDDng.`, s.id);
    for (const r of s.requires) if (!subflows[r]) err(`requires "${r}" ch\u01B0a khai b\xE1o trong subflows.`, s.id);
    const relWeb = app.platform === "web" && /^\//.test(s.deepLink ?? "");
    if (s.deepLink && !relWeb && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s.deepLink)) warn(`deepLink "${s.deepLink}" kh\xF4ng gi\u1ED1ng m\u1ED9t URL${app.platform === "web" ? " hay \u0111\u01B0\u1EDDng d\u1EABn /..." : ""}.`, s.id);
    const seen = /* @__PURE__ */ new Set();
    for (const a of s.actions) {
      if (!a.id) {
        err("C\xF3 action thi\u1EBFu id.", s.id);
        continue;
      }
      if (!ID_RE.test(a.id)) err(`Id n\xFAt "${a.id}" ph\u1EA3i l\xE0 snake_case ch\u1EEF th\u01B0\u1EDDng.`, s.id);
      if (seen.has(a.id) && !a.steps) err(`N\xFAt "${a.id}" khai b\xE1o hai l\u1EA7n m\xE0 kh\xF4ng c\xF3 steps ri\xEAng.`, s.id);
      seen.add(a.id);
      if (a.to && !screens[a.to]) err(`N\xFAt "${a.id}" tr\u1ECF t\u1EDBi m\xE0n "${a.to}" kh\xF4ng t\u1ED3n t\u1EA1i.`, s.id);
      if (a.steps && !Array.isArray(a.steps)) err(`N\xFAt "${a.id}": steps ph\u1EA3i l\xE0 danh s\xE1ch l\u1EC7nh Maestro.`, s.id);
    }
    if (s.id !== app.root && screens[app.root] && !(s.parent && screens[s.parent] && !findPath(project, s.parent)) && !findPath(project, s.id)) {
      warn("Kh\xF4ng c\xF3 \u0111\u01B0\u1EDDng v\xE0o: kh\xF4ng m\xE0n n\xE0o tr\u1ECF t\u1EDBi v\xE0 kh\xF4ng c\xF3 deepLink.", s.id);
    }
    if (!s.files.length && !s.parent) warn("Ch\u01B0a khai b\xE1o files (file code c\u1EE7a m\xE0n h\xECnh).", s.id);
  }
  for (const n of project.notes) {
    if (!screens[n.screen]) err(`Ghi ch\xFA ${n.id} g\u1EAFn v\u1EDBi m\xE0n "${n.screen}" kh\xF4ng t\u1ED3n t\u1EA1i.`);
    if (n.status && !NOTE_STATUSES.includes(n.status)) err(`Ghi ch\xFA ${n.id}: status "${n.status}" kh\xF4ng h\u1EE3p l\u1EC7.`, n.screen);
    if (n.type && !NOTE_TYPES.includes(n.type)) err(`Ghi ch\xFA ${n.id}: type "${n.type}" kh\xF4ng h\u1EE3p l\u1EC7.`, n.screen);
    if (n.region) {
      try {
        parseRegion(n.region);
      } catch (e) {
        err(`Ghi ch\xFA ${n.id}: ${e.message}`, n.screen);
      }
    }
  }
  if (code) checkCode(project, err, warn);
  for (const i of issues) if (i.screen && screens[i.screen]?.source) i.file = screens[i.screen].source;
  return issues;
}
function checkCode(project, err, warn) {
  for (const s of Object.values(project.screens)) {
    if (!s.files.length) continue;
    let source = "";
    for (const f of s.files) {
      const abs = path6.resolve(project.root, f);
      if (!fs5.existsSync(abs)) {
        err(`File ${f} kh\xF4ng t\u1ED3n t\u1EA1i.`, s.id);
        continue;
      }
      source += fs5.readFileSync(abs, "utf8") + "\n";
    }
    if (!source) continue;
    const screenRe = new RegExp(`mflowScreen\\(\\s*["'\`]${escapeRe(s.id)}["'\`]\\s*[,)]|\\b${escapeRe(screenTag(s.id))}\\b`);
    if (!s.parent && !screenRe.test(source)) err(`Code ch\u01B0a g\u1EAFn id m\xE0n h\xECnh: th\xEAm mflowScreen("${s.id}") ho\u1EB7c id ${screenTag(s.id)} v\xE0o view g\u1ED1c.`, s.id);
    if (s.ready && !new RegExp(`\\b${escapeRe(s.ready)}\\b`).test(source)) {
      warn(s.parent ? `Kh\xF4ng th\u1EA5y id ready "${s.ready}" trong files c\u1EE7a m\xE0n. G\u1EAFn id \u0111\xF3 v\xE0o ph\u1EA7n t\u1EED ch\u1EC9 c\xF3 \u1EDF tr\u1EA1ng th\xE1i n\xE0y (vd. \xF4 "Gi\u1ECF h\xE0ng tr\u1ED1ng").` : `Kh\xF4ng th\u1EA5y id ready "${s.ready}" trong files c\u1EE7a m\xE0n. G\u1EAFn id \u0111\xF3 v\xE0o ph\u1EA7n t\u1EED ch\u1EC9 hi\u1EC7n khi d\u1EEF li\u1EC7u \u0111\xE3 t\u1EA3i.`, s.id);
    }
    for (const a of s.actions) {
      if (!a.id || a.steps) continue;
      if (!new RegExp(`\\b${escapeRe(a.id)}\\b`).test(source)) {
        warn(`Kh\xF4ng th\u1EA5y id n\xFAt "${a.id}" trong files c\u1EE7a m\xE0n. G\u1EAFn mflowAction("${a.id}") ho\u1EB7c th\xEAm file ch\u1EE9a n\xFAt v\xE0o files.`, s.id);
      }
    }
  }
}

// cli/lib/maestro.mjs
import fs7 from "node:fs";
import path8 from "node:path";
import { spawn, spawnSync, execFileSync as execFileSync3 } from "node:child_process";

// cli/lib/versions.mjs
var import_pngjs = __toESM(require_png(), 1);
import fs6 from "node:fs";
import path7 from "node:path";
import crypto4 from "node:crypto";
import { execFileSync as execFileSync2 } from "node:child_process";
var sha1 = (file2) => crypto4.createHash("sha1").update(fs6.readFileSync(file2)).digest("hex");
var pad = (n) => String(n).padStart(3, "0");
var stamp = (at) => new Date(at).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
function versionFile(project, id, at, v) {
  const base = `versions/${id}/${id}_${stamp(at)}_v${pad(v)}`;
  let file2 = `${base}.png`;
  for (let k = 2; fs6.existsSync(path7.join(project.shotsDir, file2)); k++) file2 = `${base}-${k}.png`;
  return file2;
}
var runsDir = (project) => path7.join(project.mflowDir, "runs");
var DEFAULT_IGNORE = [{ x: 0, y: 0, w: 1, h: 0.045 }];
var DEFAULT_THRESHOLD = 1e-3;
function gitInfo(root) {
  const git = (...args) => execFileSync2("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { commit: git("rev-parse", "--short", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), dirty: git("status", "--porcelain", "--", ".") !== "" };
  } catch {
    return null;
  }
}
function readShots(project) {
  const data = readSnapshots(project);
  for (const [id, e] of Object.entries(data)) {
    if (e.versions) continue;
    const old = (e.history ?? []).slice().reverse();
    const versions = [...old.map((h) => ({ hash: h.hash, file: h.file, capturedAt: h.capturedAt })), { hash: e.hash, file: e.file, capturedAt: e.capturedAt }].map((v, i) => ({ v: i + 1, run: null, commit: null, diff: null, ...v })).reverse();
    data[id] = { file: e.file, hash: e.hash, capturedAt: e.capturedAt, checkedAt: e.checkedAt ?? e.capturedAt, changed: e.changed ?? false, v: versions[0].v, run: null, versions };
  }
  return data;
}
function migrateVersionNames(project, shots) {
  let n = 0;
  for (const [id, e] of Object.entries(shots)) {
    for (const ver of e.versions ?? []) {
      if (!/^versions\/.+\/v\d+-[0-9a-f]+\.png$/.test(ver.file ?? "")) continue;
      const from = path7.join(project.shotsDir, ver.file);
      if (!fs6.existsSync(from)) continue;
      const file2 = versionFile(project, id, ver.capturedAt ?? /* @__PURE__ */ new Date(), ver.v);
      fs6.renameSync(from, path7.join(project.shotsDir, file2));
      ver.file = file2;
      n++;
    }
  }
  return n;
}
var findVersion = (entry, ref) => {
  if (!entry) return null;
  if (ref === void 0 || ref === null || ref === "" || ref === "current") return entry.versions[0];
  const s = String(ref).replace(/^v/i, "");
  return entry.versions.find((x) => String(x.v) === s) ?? entry.versions.find((x) => x.hash.startsWith(s)) ?? null;
};
var versionPath = (project, ver) => path7.join(project.shotsDir, ver.file);
function ignoreRegions(project, screenId) {
  const app = project.app.shotIgnore ?? (project.app.platform === "web" ? [] : DEFAULT_IGNORE);
  return [...app, ...project.screens[screenId]?.shotIgnore ?? []];
}
function recordShot(project, shots, id, srcFile, { run = null, commit = null, at = (/* @__PURE__ */ new Date()).toISOString() } = {}) {
  const prev = shots[id];
  const current = path7.join(project.shotsDir, `${id}.png`);
  const hash = sha1(srcFile);
  const threshold = project.app.shotThreshold ?? DEFAULT_THRESHOLD;
  let diff = null;
  if (prev && fs6.existsSync(current)) {
    diff = prev.hash === hash ? { ratio: 0, box: null } : diffPng(current, srcFile, { ignore: ignoreRegions(project, id) });
    if (diff.ratio <= threshold && !diff.sizeChanged) {
      fs6.rmSync(srcFile, { force: true });
      shots[id] = { ...prev, checkedAt: at, changed: false };
      return { status: "same", v: prev.v, from: prev.v, diff };
    }
  }
  const versions = prev?.versions ?? [];
  for (const ver of versions) {
    if (ver.file === `${id}.png` && fs6.existsSync(current)) {
      const keep2 = versionFile(project, id, ver.capturedAt ?? at, ver.v);
      fs6.mkdirSync(path7.dirname(path7.join(project.shotsDir, keep2)), { recursive: true });
      fs6.copyFileSync(current, path7.join(project.shotsDir, keep2));
      ver.file = keep2;
    }
  }
  const v = (versions[0]?.v ?? 0) + 1;
  const file2 = versionFile(project, id, at, v);
  fs6.mkdirSync(path7.join(project.shotsDir, "versions", id), { recursive: true });
  fs6.copyFileSync(srcFile, path7.join(project.shotsDir, file2));
  fs6.copyFileSync(srcFile, current);
  if (path7.resolve(srcFile) !== path7.resolve(current)) fs6.rmSync(srcFile, { force: true });
  const diffInfo = diff ? { ratio: round(diff.ratio), box: diff.box, sizeChanged: diff.sizeChanged || void 0 } : null;
  versions.unshift({ v, hash, file: file2, capturedAt: at, run, commit, diff: diffInfo });
  const keep = project.app.keepVersions ?? 30;
  for (const old of versions.splice(keep)) fs6.rmSync(path7.join(project.shotsDir, old.file), { force: true });
  shots[id] = { file: `${id}.png`, hash, capturedAt: at, checkedAt: at, changed: Boolean(prev), v, run, versions };
  return { status: prev ? "changed" : "new", v, from: prev?.v ?? null, diff: diffInfo };
}
var round = (x) => Math.round(x * 1e5) / 1e5;
var inRegions = (x, y, w, h, regions) => regions.some((r) => x >= r.x * w && x < (r.x + r.w) * w && y >= r.y * h && y < (r.y + r.h) * h);
function diffPng(aFile, bFile, { ignore = [], regions = [], out = null, tolerance = 40 } = {}) {
  const a = import_pngjs.PNG.sync.read(fs6.readFileSync(aFile));
  const b = import_pngjs.PNG.sync.read(fs6.readFileSync(bFile));
  const W = Math.max(a.width, b.width), H = Math.max(a.height, b.height);
  const sizeChanged = a.width !== b.width || a.height !== b.height;
  const img = out ? new import_pngjs.PNG({ width: b.width, height: b.height }) : null;
  const regionHits = regions.map(() => 0);
  const regionArea = regions.map((r) => Math.max(1, Math.round(r.w * b.width) * Math.round(r.h * b.height)));
  let changed = 0, counted = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ignored = inRegions(x, y, W, H, ignore);
      const inA = x < a.width && y < a.height, inB = x < b.width && y < b.height;
      let diff;
      if (inA && inB) {
        const i = a.width * y + x << 2, j = b.width * y + x << 2;
        diff = Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2]) > tolerance;
      } else diff = true;
      if (!ignored) {
        counted++;
        if (diff) {
          changed++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          regions.forEach((r, k) => {
            if (inRegions(x, y, b.width, b.height, [r])) regionHits[k]++;
          });
        }
      }
      if (img && inB) {
        const j = b.width * y + x << 2;
        if (diff && !ignored) {
          img.data[j] = 230;
          img.data[j + 1] = 40;
          img.data[j + 2] = 40;
          img.data[j + 3] = 255;
        } else {
          const g = 0.3 * b.data[j] + 0.59 * b.data[j + 1] + 0.11 * b.data[j + 2];
          const v = Math.round(255 - (255 - g) * 0.35);
          img.data[j] = img.data[j + 1] = img.data[j + 2] = v;
          img.data[j + 3] = 255;
        }
      }
    }
  }
  if (img) {
    fs6.mkdirSync(path7.dirname(out), { recursive: true });
    fs6.writeFileSync(out, import_pngjs.PNG.sync.write(img));
  }
  const box = maxX < 0 ? null : { x: round(minX / W), y: round(minY / H), w: round((maxX - minX + 1) / W), h: round((maxY - minY + 1) / H) };
  return {
    ratio: counted ? changed / counted : 0,
    changedPixels: changed,
    box,
    sizeChanged,
    size: { a: [a.width, a.height], b: [b.width, b.height] },
    regions: regions.map((_, k) => round(regionHits[k] / regionArea[k]))
  };
}
function diffVersions(project, screenId, refA, refB, { image = true, regions = [] } = {}) {
  const entry = readShots(project)[screenId];
  if (!entry) throw new Error(`M\xE0n "${screenId}" ch\u01B0a c\xF3 \u1EA3nh n\xE0o.`);
  const b = findVersion(entry, refB ?? "current");
  const a = refA ? findVersion(entry, refA) : entry.versions[entry.versions.indexOf(b) + 1];
  if (!a || !b) throw new Error(`Kh\xF4ng t\xECm th\u1EA5y phi\xEAn b\u1EA3n \u0111\u1EC3 so. M\xE0n "${screenId}" c\xF3: ${entry.versions.map((x) => `v${x.v}`).join(", ")}`);
  for (const ver of [a, b]) if (!fs6.existsSync(versionPath(project, ver))) throw new Error(`Thi\u1EBFu file \u1EA3nh ${ver.file} tr\xEAn m\xE1y n\xE0y.`);
  const out = image ? path7.join(project.generatedDir, "diffs", `${screenId}-v${a.v}-v${b.v}.png`) : null;
  const res = diffPng(versionPath(project, a), versionPath(project, b), { ignore: ignoreRegions(project, screenId), regions, out });
  return { screen: screenId, from: a, to: b, image: out, ...res, ratio: round(res.ratio) };
}
var runStamp = (d) => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
function startRun(project, { trigger = null, label = null, device = null } = {}) {
  const now = /* @__PURE__ */ new Date();
  let id = `R-${runStamp(now)}`;
  for (let k = 2; fs6.existsSync(path7.join(runsDir(project), `${id}.json`)); k++) id = `R-${runStamp(now)}-${k}`;
  return { id, label, trigger, device, git: gitInfo(project.root), startedAt: now.toISOString(), finishedAt: null, results: [] };
}
function pruneRunArtifacts(project, keep = 10) {
  const dir = runsDir(project);
  if (!fs6.existsSync(dir)) return 0;
  const old = fs6.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && /^R-/.test(e.name)).map((e) => e.name).sort().reverse().slice(keep);
  for (const d of old) fs6.rmSync(path7.join(dir, d), { recursive: true, force: true });
  return old.length;
}
function pruneRuns(project, keep = 50) {
  const dir = runsDir(project);
  if (!fs6.existsSync(dir)) return 0;
  const old = fs6.readdirSync(dir).filter((f) => /^R-.*\.json$/.test(f)).sort().reverse().slice(keep);
  for (const f of old) fs6.rmSync(path7.join(dir, f), { force: true });
  return old.length;
}
var runArtifactsDir = (project, run, screenId) => path7.join(runsDir(project), run.id, screenId);
function saveRun(project, run) {
  const r = run.results;
  run.counts = {
    total: r.length,
    failed: r.filter((x) => x.status === "failed").length,
    changed: r.filter((x) => x.status === "changed").length,
    new: r.filter((x) => x.status === "new").length,
    same: r.filter((x) => x.status === "same").length
  };
  fs6.mkdirSync(runsDir(project), { recursive: true });
  fs6.writeFileSync(path7.join(runsDir(project), `${run.id}.json`), JSON.stringify(run, null, 2) + "\n");
  return run;
}
function listRuns(project, limit = 50) {
  const dir = runsDir(project);
  if (!fs6.existsSync(dir)) return [];
  return fs6.readdirSync(dir).filter((f) => /^R-.*\.json$/.test(f)).map((f) => {
    try {
      return JSON.parse(fs6.readFileSync(path7.join(dir, f), "utf8"));
    } catch {
      return null;
    }
  }).filter(Boolean).sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? "") || b.id.localeCompare(a.id)).slice(0, limit);
}
function readRun(project, id) {
  const file2 = path7.join(runsDir(project), `${id}.json`);
  if (!/^R-[\w-]+$/.test(id) || !fs6.existsSync(file2)) throw new Error(`Kh\xF4ng c\xF3 l\u01B0\u1EE3t ch\u1EA1y ${id}.`);
  return JSON.parse(fs6.readFileSync(file2, "utf8"));
}
function walk(dir) {
  if (!fs6.existsSync(dir)) return [];
  return fs6.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path7.join(dir, d.name)) : [path7.join(dir, d.name)]);
}
function describeCommand(cmd) {
  if (!cmd || typeof cmd !== "object") return null;
  const key = Object.keys(cmd).find((k) => cmd[k]);
  if (!key) return null;
  const v = cmd[key];
  const text = v?.description ?? v?.label ?? JSON.stringify(v);
  return `${key.replace(/Command$/, "")}: ${String(text).slice(0, 200)}`;
}
var tagOf = (project, id) => project.screens[id]?.tag ?? `screen_${id}`;
var stringsIn = (v) => typeof v === "string" ? v.length > 1 ? [v] : [] : v && typeof v === "object" ? Object.values(v).flatMap(stringsIn) : [];
function readFailure(project, dir, pathInfo, { match = null } = {}) {
  const all = walk(dir);
  const mine = match ? all.filter((x) => path7.basename(x).includes(match) || path7.dirname(x).includes(match)) : [];
  const files = mine.length ? mine : all;
  let step = null, error = null, raw = "";
  for (const f of files.filter((x) => /commands.*\.json$/i.test(path7.basename(x)))) {
    try {
      const data = JSON.parse(fs6.readFileSync(f, "utf8"));
      const list = Array.isArray(data) ? data : data.commands ?? [];
      const bad = list.find((c) => String(c?.metadata?.status ?? c?.status ?? "").toUpperCase() === "FAILED");
      if (bad) {
        step = describeCommand(bad.command ?? bad);
        error = bad.metadata?.error?.message ?? bad.error?.message ?? null;
        raw = JSON.stringify(bad.command ?? bad);
        break;
      }
    } catch {
    }
  }
  const shot = files.find((x) => x.endsWith(".png"));
  let stuckAt = null;
  if (raw && pathInfo) {
    if (!/tapOn/i.test(raw)) {
      for (const [i, id] of [pathInfo.start.screen, ...pathInfo.hops.map((h) => h.to)].entries()) {
        const ready = project.screens[id]?.ready;
        if (ready && raw.includes(`"${ready}"`) && !raw.includes(`${tagOf(project, id)}"`)) {
          const h = pathInfo.hops[i - 1];
          stuckAt = { from: h?.from ?? null, action: h?.action.id ?? null, to: id, kind: "ready", ready };
          break;
        }
      }
    }
    for (const h of stuckAt ? [] : pathInfo.hops) {
      if (h.action.state) {
        if (stringsIn(h.action.steps).some((x) => raw.includes(`"${x}"`))) {
          stuckAt = { from: h.from, action: h.action.label, to: h.to, kind: "state" };
          break;
        }
        continue;
      }
      if (raw.includes(tagOf(project, h.to))) {
        stuckAt = { from: h.from, action: h.action.id, to: h.to, kind: "arrive" };
        break;
      }
      if (raw.includes(h.action.id)) {
        stuckAt = { from: h.from, action: h.action.id, to: h.to, kind: "tap" };
        break;
      }
    }
    if (!stuckAt && raw.includes(tagOf(project, pathInfo.start.screen))) stuckAt = { from: null, action: null, to: pathInfo.start.screen, kind: "start" };
  }
  const log = files.find((x) => /maestro\.log$/.test(x));
  const rel = (f) => f ? path7.relative(runsDir(project), f).split(path7.sep).join("/") : null;
  return { step, error, stuckAt, shot: rel(shot), log: rel(log) };
}

// cli/lib/maestro.mjs
var NO_MAESTRO = 'Kh\xF4ng t\xECm th\u1EA5y l\u1EC7nh "maestro". C\xE0i theo https://maestro.dev r\u1ED3i th\u1EED l\u1EA1i.';
function writeFlow(project, id, suffix, content) {
  const dir = path8.join(project.generatedDir, "paths");
  fs7.mkdirSync(dir, { recursive: true });
  const file2 = path8.join(dir, `${id}.${suffix}.yaml`);
  fs7.writeFileSync(file2, content);
  return file2;
}
async function openScreen(project, id, opts = {}) {
  const p = findPath(project, id);
  if (!p) throw new Error(`M\xE0n "${id}" kh\xF4ng c\xF3 \u0111\u01B0\u1EDDng v\xE0o. Th\xEAm action tr\u1ECF t\u1EDBi n\xF3 ho\u1EB7c deepLink trong khai b\xE1o m\xE0n.`);
  console.log(`\u2192 ${pathToText(project, p)}`);
  for (const name of shellSubflows(project, [p])) {
    const cmd = project.subflows[name].shell;
    console.log(`\u2192 ${name}: ${cmd}`);
    const r = spawnSync(cmd, { cwd: project.root, shell: true, stdio: "inherit", env: { ...process.env, MFLOW_DEVICES: opts.device ?? "" } });
    if (r.status !== 0) throw new Error(`subflows.${name} l\u1ED7i: ${cmd}`);
  }
  const web = project.app.platform === "web";
  const m = project.app.mock;
  if (opts.record && !m) throw new Error("--record c\u1EA7n app.mock trong screens.yaml (v\xE0 app.mock.target l\xE0 API th\u1EADt).");
  let mock = null;
  if (m) {
    const server = await startMockServer(project, { port: m.port, target: opts.target ?? m.target, passthrough: m.passthrough, log: (l) => console.log(l) });
    const { host, cleanup } = mockHost(project, server.port, [opts.device ?? null]);
    mock = { server, cleanup, base: `http://${host}:${server.port}`, n: 0 };
  }
  let content = buildFlow(project, p, { mockBase: mock?.base });
  if (opts.record) content = content.replace(/\/_mflow\/[^\s&"']+/, `/_mflow/rec~${opts.record}`);
  const file2 = writeFlow(project, id, "open", content);
  const args = [...opts.device && !web ? ["--device", opts.device] : [], "test", ...web && project.app.screenSize ? ["--screen-size", project.app.screenSize] : [], file2];
  const code = await new Promise((resolve, reject) => {
    const child = spawn("maestro", args, { stdio: "inherit" });
    child.on("error", (e) => reject(e.code === "ENOENT" ? new Error(NO_MAESTRO) : e));
    child.on("close", resolve);
  }).catch(async (e) => {
    if (mock) {
      await mock.server.close();
      mock.cleanup();
    }
    throw e;
  });
  if (code !== 0) {
    if (mock) {
      await mock.server.close();
      mock.cleanup();
    }
    const lack = mock?.server.misses ?? [];
    throw new Error(`Kh\xF4ng t\u1EDBi \u0111\u01B0\u1EE3c m\xE0n "${id}". Xem log Maestro \u1EDF tr\xEAn: step l\u1ED7i l\xE0 chuy\u1EC3n m\xE0n b\u1ECB h\u1ECFng.${lack.length ? ` API ch\u01B0a c\xF3 mock: ${lack.map((x) => `${x.method} ${x.path}`).join(", ")}.` : ""}`);
  }
  console.log(`\u2713 App \u0111ang \u1EDF m\xE0n ${id}.`);
  if (!mock) return;
  console.log(opts.record ? `\u25CF \u0110ang ghi API v\xE0o .mflow/mocks/${opts.record}/ (b\u1EA5m ti\u1EBFp trong app \u0111\u1EC3 ghi th\xEAm). Ctrl+C \u0111\u1EC3 d\u1EEBng.` : `Server mock ${mock.base} v\u1EABn ch\u1EA1y \u0111\u1EC3 thao t\xE1c ti\u1EBFp. Ctrl+C \u0111\u1EC3 d\u1EEBng.`);
  await new Promise((resolve) => process.once("SIGINT", resolve));
  await mock.server.close();
  mock.cleanup();
  if (opts.record) console.log(`
\u0110\xE3 ghi ${mock.server.recorded.length} API v\xE0o .mflow/mocks/${opts.record}/.`);
}
function detectDevices(platform) {
  if (platform === "web") return [];
  try {
    if (platform === "ios") {
      const data = JSON.parse(execFileSync3("xcrun", ["simctl", "list", "devices", "booted", "-j"], { encoding: "utf8" }));
      return Object.values(data.devices).flat().map((d) => d.udid);
    }
    return execFileSync3("adb", ["devices"], { encoding: "utf8" }).split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((x) => x[1] === "device").map((x) => x[0]);
  } catch {
    return [];
  }
}
function maestroRunner(files, { device, headless, screenSize, outputDir, onLog, signal }) {
  return new Promise((resolve, reject) => {
    const args = [...device ? ["--device", device] : [], "test", ...headless ? ["--headless"] : [], ...screenSize ? ["--screen-size", screenSize] : [], "--test-output-dir", outputDir, ...files];
    const child = spawn("maestro", args, { cwd: outputDir, stdio: ["ignore", "pipe", "pipe"] });
    const onAbort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", onAbort, { once: true });
    let buf = "";
    const feed = (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) onLog?.(l);
    };
    child.stdout.on("data", feed);
    child.stderr.on("data", feed);
    child.on("error", (e) => reject(e.code === "ENOENT" ? new Error(NO_MAESTRO) : e));
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (buf.trim()) onLog?.(buf);
      resolve(code === 0);
    });
  });
}
function assignLanes(flows, laneCount) {
  const lanes = Array.from({ length: laneCount }, () => ({ flows: [], cost: 0 }));
  for (const f of [...flows].sort((a, b) => b.cost - a.cost)) {
    const lane = lanes.reduce((m, l) => l.cost < m.cost ? l : m);
    lane.flows.push(f);
    lane.cost += f.cost;
  }
  return lanes.filter((l) => l.flows.length);
}
function orderForSessions(project, laneFlows) {
  const key = new Map(laneFlows.map((f) => [f, sessionKey(project, f.path)]));
  const groups = /* @__PURE__ */ new Map();
  for (const f of laneFlows) {
    const k = key.get(f) ?? `\0${groups.size}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  laneFlows.splice(0, laneFlows.length, ...[...groups.values()].flat());
  let prev = null, reused = 0;
  for (const f of laneFlows) {
    const k = key.get(f);
    f.continueSession = k !== null && k === prev;
    if (f.continueSession) reused++;
    prev = k;
  }
  return reused;
}
function runShell(cmd, cwd, onLog, signal, env = {}) {
  const tail = [];
  const log = (l) => {
    tail.push(l);
    if (tail.length > 30) tail.shift();
    onLog?.(l, "shell");
  };
  return runShellRaw(cmd, cwd, log, signal, env).then((ok) => {
    if (!ok && !signal?.aborted && tail.length) {
      onLog?.(`\u2500\u2500 ${tail.length} d\xF2ng cu\u1ED1i c\u1EE7a "${cmd}" \u2500\u2500`, "mflow");
      for (const l of tail) onLog?.(l, "mflow");
    }
    return ok;
  });
}
function runShellRaw(cmd, cwd, onLog, signal, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, { cwd, shell: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
    const onAbort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", onAbort, { once: true });
    const feed = (d) => String(d).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => onLog?.(l));
    child.stdout.on("data", feed);
    child.stderr.on("data", feed);
    child.on("error", (e) => {
      onLog?.(e.message);
      resolve(false);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      resolve(code === 0);
    });
  });
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function capture(project, ids, opts = {}) {
  const run = startRun(project, { trigger: opts.trigger, label: opts.label, device: opts.devices?.join(",") ?? null });
  const shots = readShots(project);
  fs7.mkdirSync(project.shotsDir, { recursive: true });
  if (migrateVersionNames(project, shots)) writeSnapshots(project, shots);
  pruneRunArtifacts(project, project.app.keepRunArtifacts ?? 10);
  pruneRuns(project, (project.app.keepRuns ?? 50) - 1);
  const log = opts.onLog ?? (() => {
  });
  const progress = () => opts.onProgress?.(run);
  let notesTouched = false;
  const { flows, skipped } = planFlows(project, ids);
  run.plan = { screens: [...new Set(ids)].length, flows: flows.length };
  run.pending = flows.flatMap((f) => f.screens);
  for (const s of skipped) run.results.push({ screen: s.screen, status: "failed", error: s.error, ms: 0 });
  for (const f of flows) f.cost = shots[f.target] && opts.lastMs?.[f.target] || 4e3 + 2500 * (f.path.hops.length + f.screens.length);
  const web = project.app.platform === "web";
  const laneDevices = opts.devices?.length ? opts.devices : [null];
  const laneCount = web ? Math.max(1, Math.min(opts.workers ?? 4, flows.length)) : laneDevices.length;
  const lanes = assignLanes(flows, laneCount);
  log(`L\u01B0\u1EE3t ${run.id}: ${run.plan.screens} m\xE0n \u2192 ${flows.length} flow, ${lanes.length} l\xE0n ch\u1EA1y${run.git ? ` \xB7 ${run.git.branch}@${run.git.commit}${run.git.dirty ? "*" : ""}` : ""}`);
  progress();
  let mock = null;
  const finish = async () => {
    run.pending = [];
    run.current = [];
    run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (mock) {
      await mock.server.close();
      mock.cleanup();
      run.mock = { hits: mock.server.hits, misses: mock.server.misses };
      if (mock.server.misses.length) log(`\u26A0 ${mock.server.misses.length} API ch\u01B0a c\xF3 mock: ${mock.server.misses.map((m) => `${m.method} ${m.path}`).join(", ")}`);
    }
    try {
      fs7.rmdirSync(path8.dirname(runArtifactsDir(project, run, "_")));
    } catch {
    }
    saveRun(project, run);
    if (notesTouched) saveNotes(project, project.notes);
    progress();
    return run;
  };
  if (opts.build && project.app.build && flows.length) {
    log(`Build & c\xE0i app: ${project.app.build}`);
    run.current = ["build"];
    progress();
    const ok = await runShell(project.app.build, project.root, (l, src) => log(l, "build", src), opts.signal);
    if (!ok) {
      for (const f of flows) for (const s of f.screens) run.results.push({ screen: s, status: "failed", error: opts.signal?.aborted ? "\u0110\xE3 h\u1EE7y." : `Build l\u1ED7i: ${project.app.build}`, ms: 0 });
      return finish();
    }
  }
  for (const name of shellSubflows(project, flows.map((f) => f.path))) {
    const cmd = project.subflows[name].shell;
    log(`Seed ${name}: ${cmd}`);
    run.current = [name];
    progress();
    const ok = await runShell(cmd, project.root, (l, src) => log(l, name, src), opts.signal, { MFLOW_DEVICES: laneDevices.filter(Boolean).join(","), MFLOW_RUN: run.id });
    if (ok) continue;
    const error = opts.signal?.aborted ? "\u0110\xE3 h\u1EE7y." : `subflows.${name} l\u1ED7i: ${cmd}`;
    for (const f of flows.filter((x) => requiresOnPath(project, x.path).includes(name))) {
      for (const s of f.screens) run.results.push({ screen: s, status: "failed", error, ms: 0, flow: f.target });
      run.pending = run.pending.filter((x) => !f.screens.includes(x));
      for (const l of lanes) l.flows = l.flows.filter((x) => x !== f);
    }
    if (opts.signal?.aborted) return finish();
  }
  run.current = [];
  if (project.app.mock && flows.length) {
    const server = await startMockServer(project, { port: project.app.mock.port, target: project.app.mock.target, passthrough: project.app.mock.passthrough, log: (l) => log(l, "mock", "mflow") });
    const { host, cleanup } = mockHost(project, server.port, web ? [null] : laneDevices);
    mock = { server, cleanup, base: `http://${host}:${server.port}`, n: 0 };
    log(`Mock API: ${mock.base} (app nh\u1EADn qua launch argument "${project.app.mock.arg}")`);
  }
  const mockBase = mock?.base ?? null;
  const tagFlow = (f) => mock ? f.mockTag = `f${++mock.n}` : null;
  const apisOf = (flow, file2) => {
    if (!mock || !flow.mockTag) return null;
    const at = fs7.statSync(file2).mtimeMs;
    flow.shotTimes ??= [];
    const prev = Math.max(0, ...flow.shotTimes.filter((t) => t < at));
    flow.shotTimes.push(at);
    const seen = /* @__PURE__ */ new Set();
    return mock.server.calls.filter((c) => c.tag === flow.mockTag && c.at > prev && c.at <= at + 50).filter((c) => {
      const k = `${c.method} ${c.path}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map(({ method, path: p, mock: m }) => ({ method, path: p, mock: m }));
  };
  const missesOf = (f) => {
    if (!mock) return [];
    const key = mockKey(mockSets(project, requiresOnPath(project, f.path)));
    return mock.server.misses.filter((m) => m.key === key);
  };
  const reused = lanes.reduce((t, l) => t + orderForSessions(project, l.flows), 0);
  run.plan.reusedSessions = reused;
  if (reused) {
    const keeps = [...new Set(flows.filter((f) => f.continueSession).flatMap((f) => requiresOnPath(project, f.path)).filter((r) => project.subflows[r]?.keep))];
    log(`Gi\u1EEF phi\xEAn: ${reused} flow m\u1EDF l\u1EA1i app kh\xF4ng x\xF3a d\u1EEF li\u1EC7u, b\u1ECF qua ${keeps.join(", ")}`);
  }
  const t0 = Date.now();
  const record = (screen, file2, flow) => {
    const at = (/* @__PURE__ */ new Date()).toISOString();
    const apis = apisOf(flow, file2);
    const rec = recordShot(project, shots, screen, file2, { run: run.id, commit: run.git?.commit ?? null, at });
    if (apis) shots[screen].apis = apis;
    if (project.screens[screen]) shots[screen].decl = declHash(project.screens[screen]);
    writeSnapshots(project, shots);
    if (rec.status === "changed") {
      for (const n of project.notes) {
        if (n.screen === screen && (n.status === "open" || n.status === "in_progress")) {
          const rd = n.region ? diffVersions(project, screen, `v${rec.from}`, `v${rec.v}`, { image: false, regions: [n.region] }).regions?.[0] ?? null : null;
          n.status = "review";
          n.updated = at.slice(0, 19) + "Z";
          n.review = { run: run.id, from: rec.from, to: rec.v, ...rd !== null ? { regionChanged: rd > 2e-3 } : {} };
          notesTouched = true;
        }
      }
    }
    const pct = rec.diff ? ` (${(rec.diff.ratio * 100).toFixed(2)}% pixel kh\xE1c)` : "";
    log({ new: `\u2713 ${screen}: \u1EA3nh \u0111\u1EA7u ti\xEAn (v1)`, changed: `\u2713 ${screen}: v${rec.from} \u2192 v${rec.v}${pct}`, same: `\u2713 ${screen}: kh\xF4ng \u0111\u1ED5i (v${rec.v})` }[rec.status]);
    run.results.push({ screen, status: rec.status, v: rec.v, from: rec.from, diff: rec.diff, ms: Date.now() - t0, flow: flow.target, ...flow.retrying ? { retried: true } : {} });
    run.pending = run.pending.filter((x) => x !== screen);
    progress();
  };
  await Promise.all(lanes.map(async (lane, k) => {
    if (!lane.flows.length) return;
    const device = web ? null : laneDevices[k];
    const tag = device ?? (web ? `web-${k + 1}` : "m\xE1y");
    const out = path8.join(path8.dirname(runArtifactsDir(project, run, "_")), `lane-${k + 1}`);
    fs7.mkdirSync(out, { recursive: true });
    const shotName = (f, s) => `mflow-shot-${f.target}-${s}`;
    let curOut = out;
    const findShots = (names) => {
      const found = /* @__PURE__ */ new Map();
      const walk2 = (dir, depth) => {
        let entries = [];
        try {
          entries = fs7.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const e of entries) {
          const full = path8.join(dir, e.name);
          if (e.isDirectory()) {
            if (depth < 6) walk2(full, depth + 1);
            continue;
          }
          const base = e.name.replace(/\.png$/, "");
          if (names.has(base) && !found.has(base)) found.set(base, full);
        }
      };
      walk2(curOut, 0);
      walk2(flowDir, 5);
      return found;
    };
    const flowDir = path8.join(project.generatedDir, "paths", `lane-${k + 1}`);
    fs7.rmSync(flowDir, { recursive: true, force: true });
    fs7.mkdirSync(flowDir, { recursive: true });
    const files = lane.flows.map((f, i) => {
      const shotsAt = Object.fromEntries(f.screens.map((s) => [s, shotName(f, s)]));
      const file2 = path8.join(flowDir, `${String(i + 1).padStart(2, "0")}-${f.target}.yaml`);
      fs7.writeFileSync(file2, buildFlow(project, f.path, { shots: shotsAt, name: `mflow-${f.target}`, continueSession: f.continueSession, mockBase, mockTag: tagFlow(f) }));
      return file2;
    });
    const done = /* @__PURE__ */ new Set();
    const sweep = (final = false) => {
      const want = new Set(lane.flows.flatMap((f) => f.screens.filter((s) => !done.has(`${f.target}/${s}`)).map((s) => shotName(f, s))));
      if (!want.size) return;
      const found = findShots(want);
      for (const f of lane.flows) for (const s of f.screens) {
        const key = `${f.target}/${s}`;
        if (done.has(key)) continue;
        const file2 = found.get(shotName(f, s));
        if (!file2) continue;
        const st = fs7.statSync(file2);
        if (!final && (st.size === 0 || Date.now() - st.mtimeMs < 300)) continue;
        try {
          record(s, file2, f);
          done.add(key);
        } catch (e) {
          if (final) {
            log(`\u2717 ${s}: ${e.message}`);
            done.add(key);
          }
        }
      }
    };
    let active = null;
    const pendingOf = (f) => f.screens.filter((x) => !done.has(`${f.target}/${x}`));
    const updateCurrent = () => {
      if (!active || !pendingOf(active).length) active = lane.flows.find((f) => pendingOf(f).length) ?? null;
      lane.current = active ? pendingOf(active) : [];
      run.current = lanes.flatMap((l) => l.current ?? []);
    };
    const laneLog = (l) => {
      const hit = lane.flows.find((f) => l.includes(`mflow-${f.target}`) && pendingOf(f).length);
      if (hit && hit !== active) {
        active = hit;
        updateCurrent();
        progress();
      }
      log(l, lanes.length > 1 ? tag : void 0, "maestro");
    };
    updateCurrent();
    const timer = setInterval(() => {
      sweep(false);
      updateCurrent();
    }, 400);
    const runner = opts.runner ?? maestroRunner;
    const attempt = async (runFiles, runFlows, outputDir) => {
      try {
        return await runner(runFiles, { device, headless: web, screenSize: web ? project.app.screenSize : null, outputDir, onLog: laneLog, signal: opts.signal }, { flows: runFlows, shotsAt: (f, s) => path8.join(outputDir, shotName(f, s)) });
      } catch (e) {
        log(`\u2717 ${tag}: ${e.message}`);
        return false;
      } finally {
        await sleep(opts.runner ? 0 : 300);
        sweep(true);
      }
    };
    let ok = await attempt(files, lane.flows, out);
    let failOut = out;
    for (let i = 1; i <= (project.app.retries ?? 0) && !ok && !opts.signal?.aborted; i++) {
      const again = lane.flows.filter((f) => pendingOf(f).length);
      if (!again.length) break;
      log(`\u21BB Ch\u1EA1y l\u1EA1i ${again.length} flow l\u1ED7i (l\u1EA7n ${i}): ${again.map((f) => f.target).join(", ")}`, lanes.length > 1 ? tag : void 0);
      const retryFiles = again.map((f, j) => {
        const missing = pendingOf(f);
        f.retrying = true;
        const file2 = path8.join(flowDir, `retry${i}-${String(j + 1).padStart(2, "0")}-${f.target}.yaml`);
        fs7.writeFileSync(file2, buildFlow(project, f.path, { shots: Object.fromEntries(missing.map((s) => [s, shotName(f, s)])), name: `mflow-${f.target}`, mockBase, mockTag: tagFlow(f) }));
        return file2;
      });
      failOut = `${out}-retry${i}`;
      fs7.mkdirSync(failOut, { recursive: true });
      curOut = failOut;
      ok = await attempt(retryFiles, again.map((f) => ({ ...f, screens: pendingOf(f) })), failOut);
    }
    clearInterval(timer);
    for (const f of lane.flows) {
      const missing = f.screens.filter((s) => !done.has(`${f.target}/${s}`));
      if (!missing.length) continue;
      const failure = opts.signal?.aborted ? null : readFailure(project, f.retrying ? failOut : out, f.path, { match: f.target });
      const st = failure?.stuckAt;
      const where = !st ? "" : st.kind === "tap" ? ` K\u1EB9t khi b\u1EA5m ${st.action} tr\xEAn m\xE0n ${st.from}.` : st.kind === "state" ? ` T\u1EDBi m\xE0n ${st.from} r\u1ED3i nh\u01B0ng kh\xF4ng v\xE0o \u0111\u01B0\u1EE3c tr\u1EA1ng th\xE1i "${st.action}" (m\u1ED9t b\u01B0\u1EDBc trong steps l\u1ED7i).` : st.kind === "ready" ? ` M\xE0n ${st.to} m\u1EDF r\u1ED3i nh\u01B0ng d\u1EEF li\u1EC7u ch\u01B0a t\u1EA3i xong (kh\xF4ng th\u1EA5y ${st.ready}).` : ` Kh\xF4ng th\u1EA5y m\xE0n ${st.to}${st.action ? ` sau khi b\u1EA5m ${st.action}` : ""}.`;
      const noServer = web && !st && /launchApp/.test(JSON.stringify(failure?.step ?? "")) ? ` Kh\xF4ng m\u1EDF \u0111\u01B0\u1EE3c ${project.app.url}: dev server/staging \u0111\xE3 ch\u1EA1y ch\u01B0a?` : "";
      const lack = missesOf(f);
      const noMock = lack.length ? ` API ch\u01B0a c\xF3 mock: ${lack.map((m) => `${m.method} ${m.path} (th\xEAm ${m.suggest})`).join(", ")}.` : "";
      for (const s of missing) {
        const error = opts.signal?.aborted ? "\u0110\xE3 h\u1EE7y." : `Maestro d\u1EEBng gi\u1EEFa \u0111\u01B0\u1EDDng.${where}${noServer}${noMock}`;
        log(`\u2717 ${s}: ${error}`);
        run.results.push({ screen: s, status: "failed", error, failure, ...lack.length ? { mockMisses: lack } : {}, path: pathToText(project, findPath(project, s)), ms: Date.now() - t0, flow: f.target, ...f.retrying ? { retried: true } : {} });
      }
      run.pending = run.pending.filter((x) => !missing.includes(x));
    }
    lane.current = [];
    run.current = lanes.flatMap((l) => l.current ?? []);
    if (ok || !lane.flows.some((f) => f.screens.some((s) => !done.has(`${f.target}/${s}`)))) {
      for (const d of fs7.readdirSync(path8.dirname(out)).filter((x) => x === path8.basename(out) || x.startsWith(`${path8.basename(out)}-retry`))) {
        fs7.rmSync(path8.join(path8.dirname(out), d), { recursive: true, force: true });
      }
    } else if (failOut !== out) fs7.rmSync(out, { recursive: true, force: true });
    progress();
  }));
  if (opts.signal?.aborted) run.cancelled = true;
  return finish();
}

// cli/lib/screens.mjs
var import_yaml3 = __toESM(require_dist(), 1);
import fs9 from "node:fs";
import path10 from "node:path";

// cli/lib/graph.mjs
import fs8 from "node:fs";
import path9 from "node:path";
import { execFileSync as execFileSync4 } from "node:child_process";
function staleScreens(project, shots = readShots(project), runs = listRuns(project, 20)) {
  const last = {};
  for (const r of runs) for (const x of r.results) if (!last[x.screen]) last[x.screen] = x;
  const out = {};
  for (const s of Object.values(project.screens)) {
    if (!findPath(project, s.id)) continue;
    const e = shots[s.id];
    const reasons = [];
    if (!e) reasons.push("ch\u01B0a c\xF3 \u1EA3nh");
    if (last[s.id]?.status === "failed") reasons.push("l\u01B0\u1EE3t tr\u01B0\u1EDBc l\u1ED7i");
    if (e) {
      const since = new Date(e.checkedAt ?? e.capturedAt).getTime();
      const edited = s.files.filter((f) => {
        try {
          return fs8.statSync(path9.resolve(project.root, f)).mtimeMs > since;
        } catch {
          return false;
        }
      });
      if (edited.length) reasons.push(`s\u1EEDa code: ${edited.map((f) => path9.basename(f)).join(", ")}`);
      if (e.decl && e.decl !== declHash(s)) reasons.push(`s\u1EEDa khai b\xE1o${s.source ? `: ${s.source}` : ""}`);
      const fixed = project.notes.filter((n) => n.screen === s.id && n.resolution && n.status === "review" && new Date(n.updated ?? 0).getTime() > since);
      if (fixed.length) reasons.push(`dev b\xE1o \u0111\xE3 s\u1EEDa ${fixed.map((n) => n.id).join(", ")}`);
    }
    if (reasons.length) out[s.id] = reasons;
  }
  return out;
}
var shotUrl = (file2, hash) => `shots/${file2.split("/").map(encodeURIComponent).join("/")}?v=${hash.slice(0, 8)}`;
function buildGraph(project) {
  const shots = readShots(project);
  const issues = validate(project, { code: true });
  const runs = listRuns(project, 50);
  const last = {};
  for (const r of runs) for (const x of r.results) if (!last[x.screen]) last[x.screen] = { run: r.id, at: r.startedAt, ...x };
  const stale = staleScreens(project, shots, runs);
  const screens = Object.values(project.screens).map((s) => {
    const p = findPath(project, s.id);
    const e = shots[s.id];
    return {
      ...s,
      path: p ? describePath(project, p) : null,
      lastResult: last[s.id] ?? null,
      stale: stale[s.id] ?? null,
      shot: e ? {
        url: shotUrl(e.file, e.hash),
        capturedAt: e.capturedAt,
        checkedAt: e.checkedAt,
        changed: e.changed,
        v: e.v,
        run: e.run,
        versions: e.versions.map((x) => ({ v: x.v, hash: x.hash.slice(0, 8), url: shotUrl(x.file, x.hash), capturedAt: x.capturedAt, run: x.run, commit: x.commit, diff: x.diff }))
      } : null
    };
  });
  return {
    app: project.app,
    subflows: project.subflows,
    screens,
    notes: project.notes,
    issues,
    runs: runs.map(({ results, ...r }) => r)
  };
}
function changedScreens(project, base = "HEAD") {
  let out;
  try {
    out = execFileSync4("git", ["-C", project.root, "diff", "--name-only", "--relative", base], { encoding: "utf8" });
    out += execFileSync4("git", ["-C", project.root, "ls-files", "--others", "--exclude-standard"], { encoding: "utf8" });
  } catch {
    throw new Error("Kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c git diff. --changed ch\u1EC9 d\xF9ng \u0111\u01B0\u1EE3c trong git repo.");
  }
  const changed = new Set(out.split("\n").map((l) => l.trim()).filter(Boolean));
  return Object.values(project.screens).filter((s) => s.files.some((f) => changed.has(f.replace(/^\.\//, ""))) || s.source && !s.source.endsWith("screens.yaml") && changed.has(s.source)).map((s) => s.id);
}

// cli/lib/screens.mjs
function splitScreens(project, { byGroup = false } = {}) {
  const text = fs9.readFileSync(project.screensFile, "utf8");
  const doc = import_yaml3.default.parseDocument(text);
  const node = doc.get("screens", true);
  if (!node || !import_yaml3.default.isMap(node) || !node.items.length) return [];
  const slug2 = (g) => String(g).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "khac";
  const plan = node.items.map((pair, i) => {
    const id = String(pair.key.value ?? pair.key);
    const group = import_yaml3.default.isMap(pair.value) ? pair.value.get("group") : null;
    const dir = byGroup && group ? path10.join(project.screensDir, slug2(group)) : project.screensDir;
    const comment = pair.key?.commentBefore ?? (i === 0 ? node.commentBefore : null) ?? null;
    return { id, pair, comment, file: path10.join(dir, `${id}.yaml`) };
  });
  const exists = plan.filter((x) => fs9.existsSync(x.file));
  if (exists.length) throw new Error(`\u0110\xE3 c\xF3 file: ${exists.map((x) => path10.relative(project.root, x.file)).join(", ")}. X\xF3a ho\u1EB7c g\u1ED9p tay tr\u01B0\u1EDBc.`);
  for (const { id, pair, comment: before, file: file2 } of plan) {
    const d = new import_yaml3.default.Document(pair.value ?? {});
    d.commentBefore = ` M\xE0n "${id}" (id = t\xEAn file). Code g\u1EAFn screen_${id} v\xE0o view g\u1ED1c. C\xFA ph\xE1p: references/screens-yaml.md${before ? `
${before}` : ""}`;
    fs9.mkdirSync(path10.dirname(file2), { recursive: true });
    fs9.writeFileSync(file2, d.toString({ lineWidth: 0, flowCollectionPadding: false }));
  }
  doc.delete("screens");
  const out = doc.toString({ lineWidth: 0, flowCollectionPadding: false }).trimEnd() + "\n\n# M\xE0n h\xECnh: m\u1ED7i m\xE0n m\u1ED9t file .mflow/screens/<id>.yaml (c\xF9ng c\xE1c tr\u1EA1ng th\xE1i c\u1EE7a n\xF3).\n";
  fs9.writeFileSync(project.screensFile, out);
  return plan.map((x) => path10.relative(project.root, x.file));
}
function describeScreen(project, id) {
  const s = project.screens[id];
  if (!s) {
    const near = Object.keys(project.screens).filter((k) => k.includes(id) || id.includes(k)).slice(0, 8);
    throw new Error(`Kh\xF4ng c\xF3 m\xE0n "${id}".${near.length ? ` G\u1EA7n gi\u1ED1ng: ${near.join(", ")}.` : ""}`);
  }
  const incoming = [];
  for (const o of Object.values(project.screens)) {
    for (const a of o.actions) if (a.to === id) incoming.push({ from: o.id, id: a.id, label: a.label });
    for (const e of stateEdges(project, o.id)) if (e.to === id) incoming.push({ from: o.id, id: e.id, label: e.label, state: true });
  }
  const p = findPath(project, id);
  const shot = readShots(project)[id] ?? null;
  return {
    id,
    name: s.name,
    group: s.group,
    source: s.source,
    files: s.files,
    parent: s.parent,
    state: s.state,
    from: s.from ?? null,
    steps: s.steps ?? null,
    requires: s.requires,
    deepLink: s.deepLink,
    ready: s.ready,
    timeout: s.timeout,
    path: p ? pathToText(project, p) : null,
    mock: p && project.app.mock ? mockKey(mockSets(project, requiresOnPath(project, p))) : null,
    incoming,
    actions: s.actions.map((a) => ({ id: a.id, label: a.label, to: a.to, custom: Boolean(a.steps) })),
    states: s.states.map((sid) => ({ id: sid, name: project.screens[sid].stateName, from: project.screens[sid].from, requires: project.screens[sid].requires, steps: project.screens[sid].steps.length, ready: project.screens[sid].ready })),
    shot: shot ? { v: shot.v ?? null, file: shot.file ?? null, at: shot.checkedAt ?? shot.capturedAt ?? null } : null,
    apis: shot?.apis ?? null,
    // ghi ở lần chụp gần nhất có mock
    notes: project.notes.filter((n) => n.screen === id && n.status !== "done").map((n) => ({ id: n.id, status: n.status, text: n.text }))
  };
}
function screenToText(d) {
  const L = [];
  L.push(`${d.id} \xB7 ${d.name}${d.source ? `   (${d.source})` : ""}`);
  if (d.parent) L.push(`Tr\u1EA1ng th\xE1i "${d.state}" c\u1EE7a m\xE0n ${d.parent}${d.from ? `, \u0111i ti\u1EBFp t\u1EEB ${d.parent}@${d.from}` : ""}${d.steps?.length ? `, ${d.steps.length} b\u01B0\u1EDBc` : ""}`);
  const meta = [d.group && `nh\xF3m ${d.group}`, d.requires.length && `requires ${d.requires.join(", ")}`, d.deepLink && `deepLink ${d.deepLink}`, d.ready && `ready ${d.ready}`, d.mock && `mock ${d.mock}`].filter(Boolean);
  if (meta.length) L.push(meta.join(" \xB7 "));
  L.push(`\u0110\u01B0\u1EDDng \u0111i: ${d.path ?? "KH\xD4NG C\xD3 (kh\xF4ng m\xE0n n\xE0o tr\u1ECF t\u1EDBi, kh\xF4ng deepLink)"}`);
  L.push(`V\xE0o t\u1EEB: ${d.incoming.length ? d.incoming.map((x) => `${x.from} [${x.state ? `tr\u1EA1ng th\xE1i "${x.label}"` : `${x.id} "${x.label}"`}]`).join(", ") : "\u2014"}`);
  if (d.actions.length) L.push(`\u0110i t\u1EDBi: ${d.actions.map((a) => `${a.id} "${a.label}" \u2192 ${a.to ?? "?"}${a.custom ? " (steps)" : ""}`).join(", ")}`);
  if (d.states.length) L.push(`Tr\u1EA1ng th\xE1i: ${d.states.map((x) => `${x.id} "${x.name}"${x.requires.length ? ` requires ${x.requires.join(",")}` : ""}${x.steps ? ` ${x.steps} b\u01B0\u1EDBc` : ""}`).join(" \xB7 ")}`);
  if (d.files.length) L.push(`Code: ${d.files.join(", ")}`);
  if (d.apis) L.push(`API (l\u1EA7n ch\u1EE5p g\u1EA7n nh\u1EA5t): ${d.apis.length ? d.apis.map((a) => `${a.method} ${a.path} \u2192 ${a.mock ?? "CH\u01AFA C\xD3 MOCK"}`).join(" \xB7 ") : "kh\xF4ng g\u1ECDi API n\xE0o"}`);
  L.push(`\u1EA2nh: ${d.shot ? `v${d.shot.v ?? "?"}${d.shot.at ? ` (${d.shot.at.slice(0, 16).replace("T", " ")})` : ""}` : "ch\u01B0a c\xF3"}`);
  if (d.notes.length) L.push(`Task: ${d.notes.map((n) => `${n.id} [${n.status}] ${n.text}`).join(" | ")}`);
  return L.join("\n");
}
function projectStatus(project, { limit = 15 } = {}) {
  const runs = listRuns(project, 20);
  const last = runs[0] ?? null;
  const issues = validate(project, { code: true });
  const notes = project.notes.filter((n) => n.status !== "done");
  const stale = staleScreens(project, readShots(project), runs);
  return {
    screens: Object.keys(project.screens).length,
    lastRun: last && {
      id: last.id,
      at: last.startedAt,
      counts: last.counts ?? null,
      failed: last.results.filter((r) => r.status === "failed").map((r) => ({ screen: r.screen, error: r.error })),
      flaky: last.results.filter((r) => r.retried && r.status !== "failed").map((r) => r.screen)
    },
    review: notes.filter((n) => n.status === "review").map((n) => ({ id: n.id, screen: n.screen, author: n.author ?? null, text: n.text })),
    open: notes.filter((n) => n.status !== "review").map((n) => ({ id: n.id, screen: n.screen, status: n.status, author: n.author ?? null, text: n.text })),
    stale: Object.entries(stale).map(([screen, why]) => ({ screen, why })),
    errors: issues.filter((i) => i.level === "error").map((i) => ({ screen: i.screen, message: i.message, file: i.file ?? null })),
    warnings: issues.filter((i) => i.level !== "error").length,
    limit
  };
}
function statusToText(st) {
  const L = [], cut = (t, n = 90) => t.length > n ? `${t.slice(0, n - 1)}\u2026` : t;
  const more = (list) => list.length > st.limit ? [`  \u2026 v\xE0 ${list.length - st.limit} m\u1EE5c n\u1EEFa (--json \u0111\u1EC3 xem h\u1EBFt)`] : [];
  const r = st.lastRun;
  if (r) {
    const c = r.counts;
    L.push(`L\u01B0\u1EE3t g\u1EA7n nh\u1EA5t ${r.id}${c ? `: ${c.total - c.failed}/${c.total} m\xE0n ch\u1EE5p \u0111\u01B0\u1EE3c, ${c.changed} \u0111\u1ED5i, ${c.failed} l\u1ED7i` : ""}`);
    for (const f of r.failed.slice(0, st.limit)) L.push(`  \u2717 ${f.screen}: ${cut(f.error ?? "", 140)}`);
    L.push(...more(r.failed));
    if (r.flaky.length) L.push(`  \u21BB ch\u1EADp ch\u1EDDn: ${r.flaky.join(", ")}`);
  } else L.push("Ch\u01B0a c\xF3 l\u01B0\u1EE3t ch\u1EE5p n\xE0o.");
  L.push(`Task ch\u1EDD QC: ${st.review.length}`);
  for (const n of st.review.slice(0, st.limit)) L.push(`  ${n.id} [${n.screen}] ${cut(n.text)}${n.author ? ` \xB7 ${n.author}` : ""}`);
  L.push(...more(st.review));
  L.push(`Task \u0111ang m\u1EDF: ${st.open.length}`);
  for (const n of st.open.slice(0, st.limit)) L.push(`  ${n.id} [${n.screen}] ${n.status === "in_progress" ? "(\u0111ang l\xE0m) " : ""}${cut(n.text)}${n.author ? ` \xB7 ${n.author}` : ""}`);
  L.push(...more(st.open));
  L.push(`C\u1EA7n ch\u1EE5p l\u1EA1i: ${st.stale.length}`);
  for (const s of st.stale.slice(0, st.limit)) L.push(`  ${s.screen}: ${s.why.join("; ")}`);
  L.push(...more(st.stale));
  L.push(`B\u1EA3n \u0111\u1ED3: ${st.screens} m\xE0n \xB7 ${st.errors.length} l\u1ED7i \xB7 ${st.warnings} c\u1EA3nh b\xE1o`);
  for (const e of st.errors.slice(0, st.limit)) L.push(`  \u2717 ${e.screen ? `[${e.screen}] ` : ""}${e.message}${e.file && !e.file.endsWith("screens.yaml") ? ` (${e.file})` : ""}`);
  L.push(...more(st.errors));
  return L.join("\n");
}

// cli/lib/serve.mjs
import fs11 from "node:fs";
import http2 from "node:http";
import path12 from "node:path";

// cli/lib/jobs.mjs
import fs10 from "node:fs";
import path11 from "node:path";
var MODE_LABEL = { screens: "Ch\u1EE5p l\u1EA1i m\xE0n \u0111\xE3 ch\u1ECDn", stale: "Ch\u1EE5p m\xE0n c\u1EA7n ch\u1EE5p l\u1EA1i", all: "Ch\u1EE5p l\u1EA1i t\u1EA5t c\u1EA3" };
function createLock() {
  let holder = null;
  const waiters = [];
  return {
    get holder() {
      return holder;
    },
    acquire(who) {
      if (!holder) {
        holder = who;
        return Promise.resolve();
      }
      return new Promise((resolve) => waiters.push({ who, resolve }));
    },
    release() {
      const n = waiters.shift();
      holder = n?.who ?? null;
      n?.resolve();
    }
  };
}
function createJobQueue(root, { devices = null, workers = null, watch = false, log = console.log, runner = void 0, lock = null, name = null } = {}) {
  const jobs = [];
  let seq = 0;
  let running = null;
  const pub = (j) => ({
    id: j.id,
    mode: j.mode,
    label: j.label,
    source: j.source,
    build: j.build,
    status: j.status,
    screens: j.screens,
    createdAt: j.createdAt,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
    error: j.error,
    runId: j.runId,
    progress: j.progress,
    pending: j.pending ?? null,
    waitingFor: j.waitingFor ?? null,
    log: j.log.slice(-60)
  });
  const resolveScreens = (project, j) => {
    if (j.mode === "all") return Object.keys(project.screens).filter((id) => findPath(project, id));
    if (j.mode === "stale") return [.../* @__PURE__ */ new Set([...Object.keys(staleScreens(project)), ...(j.extra ?? []).filter((id) => project.screens[id])])];
    return j.screens.filter((id) => project.screens[id]);
  };
  async function runNext() {
    if (running) return;
    const next = jobs.filter((j2) => j2.status === "queued").sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt))[0];
    if (!next) return;
    running = next;
    const j = next;
    if (lock) {
      if (lock.holder) j.waitingFor = lock.holder;
      await lock.acquire(name ?? root);
      delete j.waitingFor;
      if (j.status !== "queued") {
        lock.release();
        running = null;
        setImmediate(runNext);
        return;
      }
    }
    j.status = "running";
    j.startedAt = (/* @__PURE__ */ new Date()).toISOString();
    j.controller = new AbortController();
    try {
      const project = loadProject(root);
      const ids = resolveScreens(project, j);
      j.screens = ids;
      if (!ids.length) {
        j.status = "done";
        j.log.push("Kh\xF4ng c\xF3 m\xE0n n\xE0o c\u1EA7n ch\u1EE5p.");
        return;
      }
      const devs = devices === "auto" ? detectDevices(project.app.platform) : devices;
      j.progress = { total: ids.length, done: 0, failed: 0, current: [], flows: 0 };
      const names = ids.slice(0, 3).map((id) => project.screens[id].name).join(", ") + (ids.length > 3 ? ` +${ids.length - 3}` : "");
      const run = await capture(project, ids, {
        label: j.label ?? (j.mode === "screens" ? `Ch\u1EE5p l\u1EA1i: ${names}` : `${MODE_LABEL[j.mode]} (${ids.length} m\xE0n)`),
        trigger: `job ${j.id} \xB7 ${MODE_LABEL[j.mode]}`,
        devices: devs?.length ? devs : null,
        workers,
        build: j.build,
        signal: j.controller.signal,
        runner,
        onLog: (line, lane) => {
          j.log.push(lane ? `[${lane}] ${line}` : line);
          if (j.log.length > 400) j.log.splice(0, j.log.length - 400);
        },
        onProgress: (r) => {
          j.runId = r.id;
          j.pending = r.pending ?? [];
          j.progress = {
            total: r.plan?.screens ?? ids.length,
            flows: r.plan?.flows ?? 0,
            done: r.results.filter((x) => x.status !== "failed").length,
            failed: r.results.filter((x) => x.status === "failed").length,
            current: (r.current ?? []).filter((x) => r.pending?.includes(x) || x === "build")
          };
        }
      });
      j.runId = run.id;
      j.status = run.cancelled ? "cancelled" : "done";
    } catch (e) {
      j.status = "failed";
      j.error = e.message;
      j.log.push(`\u2717 ${e.message}`);
    } finally {
      j.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
      delete j.controller;
      running = null;
      lock?.release();
      const old = jobs.filter((x) => ["done", "failed", "cancelled"].includes(x.status));
      for (const x of old.slice(0, Math.max(0, old.length - 20))) jobs.splice(jobs.indexOf(x), 1);
      setImmediate(runNext);
    }
  }
  function enqueue(req) {
    const mode = ["screens", "stale", "all"].includes(req.mode) ? req.mode : "screens";
    const project = loadProject(root);
    let screens = mode === "screens" ? [...new Set(req.screens ?? [])] : null;
    if (mode === "screens") {
      const bad = screens.filter((id) => !project.screens[id]);
      if (bad.length) throw new Error(`Kh\xF4ng c\xF3 m\xE0n: ${bad.join(", ")}`);
      if (!screens.length) throw new Error("C\u1EA7n \xEDt nh\u1EA5t m\u1ED9t m\xE0n.");
    }
    const build = Boolean(req.build && project.app.build);
    let skipped = [];
    if (mode === "screens" && running && !build && !running.build) {
      const pending = new Set(running.pending ?? []);
      skipped = screens.filter((id) => pending.has(id));
      screens = screens.filter((id) => !pending.has(id));
      if (!screens.length) return { job: pub(running), merged: true, skipped };
    }
    const queued = jobs.find((j) => j.status === "queued" && j.build === build);
    if (queued) {
      if (queued.mode === "all" || mode === "all") {
        queued.mode = "all";
        queued.screens = null;
      } else if (queued.mode === "stale" || mode === "stale") {
        queued.mode = "stale";
        queued.extra = [.../* @__PURE__ */ new Set([...queued.extra ?? [], ...queued.screens ?? [], ...screens ?? []])];
        queued.screens = null;
      } else queued.screens = [.../* @__PURE__ */ new Set([...queued.screens, ...screens])];
      queued.priority = Math.min(queued.priority, priorityOf(mode, screens));
      queued.label = queued.label ?? req.label ?? null;
      return { job: pub(queued), merged: true, skipped };
    }
    const job = {
      id: `J-${++seq}`,
      mode,
      screens,
      label: req.label || null,
      build,
      source: req.source ?? "viewer",
      status: "queued",
      priority: priorityOf(mode, screens),
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      log: [],
      progress: null
    };
    jobs.push(job);
    setImmediate(runNext);
    return { job: pub(job), merged: false, skipped };
  }
  const priorityOf = (mode, screens) => mode === "screens" && screens.length <= 3 ? 0 : mode === "all" ? 2 : 1;
  function cancel(id) {
    const j = jobs.find((x) => x.id === id);
    if (!j) throw new Error(`Kh\xF4ng c\xF3 job ${id}.`);
    if (j.status === "queued") {
      j.status = "cancelled";
      j.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    } else if (j.status === "running") j.controller?.abort();
    return pub(j);
  }
  const watchers = [];
  if (watch) {
    const project = loadProject(root);
    const files = new Set(Object.values(project.screens).flatMap((s) => s.files.map((f) => path11.resolve(root, f))));
    const dirs = new Set([...files].map((f) => path11.dirname(f)).filter((d) => fs10.existsSync(d)));
    let timer = null;
    for (const d of dirs) {
      try {
        watchers.push(fs10.watch(d, (ev, name2) => {
          if (!name2 || !files.has(path11.join(d, String(name2)))) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            const { job, merged } = enqueue({ mode: "stale", build: true, source: "watch", label: "T\u1EF1 ch\u1EE5p sau khi s\u1EEDa code" });
            log(`[watch]${name2 ? ` ${name2}:` : ""} code \u0111\u1ED5i \u2192 ${merged ? "g\u1ED9p v\xE0o" : "t\u1EA1o"} ${job.id}`);
          }, 4e3);
        }));
      } catch {
      }
    }
    log(`[watch]${name ? ` ${name}:` : ""} theo d\xF5i ${files.size} file trong ${dirs.size} th\u01B0 m\u1EE5c`);
  }
  return {
    enqueue,
    cancel,
    list: () => jobs.slice().reverse().map(pub),
    close: () => watchers.forEach((w) => w.close())
  };
}

// cli/lib/serve.mjs
var TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function sendFile(res, file2) {
  if (!file2 || !fs11.existsSync(file2) || !fs11.statSync(file2).isFile()) return send(res, 404, { error: "not found" });
  send(res, 200, fs11.readFileSync(file2), TYPES[path12.extname(file2)] ?? "application/octet-stream");
}
function safeJoin(base, rel) {
  const abs = path12.resolve(base, rel);
  return abs.startsWith(base + path12.sep) ? abs : null;
}
async function readBody(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 1e5) throw new Error("Body qu\xE1 l\u1EDBn.");
  }
  return data ? JSON.parse(data) : {};
}
var isLoopback = (req) => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress);
function summary(p) {
  if (p.missing) return { ...p };
  try {
    const project = loadProject(p.root);
    const run = listRuns(project, 1)[0];
    const open = project.notes.filter((n) => ["open", "in_progress"].includes(n.status)).length;
    const review = project.notes.filter((n) => n.status === "review").length;
    return {
      ...p,
      name: project.app.name,
      platform: project.app.platform,
      appId: project.app.id ?? project.app.url,
      screens: Object.keys(project.screens).length,
      open,
      review,
      lastRun: run ? { id: run.id, label: run.label, startedAt: run.startedAt, counts: run.counts } : null
    };
  } catch (e) {
    return { ...p, error: e.message };
  }
}
function serve(root, { port = 4600, host = "127.0.0.1", jobs = false, watch = false, devices = null, workers = null } = {}) {
  const first = root ? addProject(root) : null;
  const lock = createLock();
  const queues = /* @__PURE__ */ new Map();
  const queueFor = (p) => {
    if (!jobs) return null;
    if (!queues.has(p.id)) queues.set(p.id, createJobQueue(p.root, { devices, workers, watch, lock, name: p.name }));
    return queues.get(p.id);
  };
  if (jobs) {
    for (const p of listProjects()) if (!p.missing) queueFor(p);
  }
  const index = path12.join(VIEWER_DIR, "index.html");
  const server = http2.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (req.method === "GET" && url.pathname.startsWith("/assets/")) {
        return sendFile(res, safeJoin(VIEWER_DIR, url.pathname.slice(1)));
      }
      if (req.method === "GET" && url.pathname === "/") {
        if (!fs11.existsSync(index)) return send(res, 500, "Viewer ch\u01B0a \u0111\u01B0\u1EE3c build. Ch\u1EA1y: npm run build:viewer", "text/plain; charset=utf-8");
        return sendFile(res, index);
      }
      if (url.pathname === "/api/projects" && req.method === "GET") {
        return send(res, 200, { projects: listProjects().map(summary), canEdit: isLoopback(req), jobs });
      }
      if (url.pathname === "/api/projects" && req.method === "POST") {
        if (!isLoopback(req)) return send(res, 403, { error: "Ch\u1EC9 th\xEAm project \u0111\u01B0\u1EE3c t\u1EEB ch\xEDnh m\xE1y ch\u1EA1y server." });
        const p = addProject(String((await readBody(req)).root ?? "").trim() || ".");
        queueFor(p);
        return send(res, 201, summary(p));
      }
      const del = /^\/api\/projects\/([\w-]+)$/.exec(url.pathname);
      if (del && req.method === "DELETE") {
        if (!isLoopback(req)) return send(res, 403, { error: "Ch\u1EC9 b\u1ECF project \u0111\u01B0\u1EE3c t\u1EEB ch\xEDnh m\xE1y ch\u1EA1y server." });
        queues.get(del[1])?.close();
        queues.delete(del[1]);
        return send(res, 200, removeProject(del[1]));
      }
      const pm = /^\/p\/([\w-]+)(\/.*)?$/.exec(url.pathname);
      if (!pm) return send(res, 404, { error: "not found" });
      const entry = getProject(pm[1]);
      if (!entry) return send(res, 404, { error: `Kh\xF4ng c\xF3 project ${pm[1]}. M\u1EDF / \u0111\u1EC3 ch\u1ECDn project.` });
      const sub = pm[2] ?? "";
      if (req.method === "GET" && (sub === "" || sub === "/")) {
        if (sub === "") {
          res.writeHead(302, { location: `/p/${entry.id}/` });
          return res.end();
        }
        return sendFile(res, index);
      }
      const root2 = entry.root;
      const queue = queueFor(entry);
      if (req.method === "GET" && sub === "/api/graph") {
        return send(res, 200, {
          ...buildGraph(loadProject(root2)),
          project: { id: entry.id, root: root2 },
          jobs: queue?.list() ?? [],
          jobsEnabled: Boolean(queue),
          watch: Boolean(queue && watch)
        });
      }
      if (sub === "/api/jobs" || sub.startsWith("/api/jobs/")) {
        if (!queue) return send(res, 403, { error: "Job ch\u1EE5p \u1EA3nh \u0111ang t\u1EAFt. Ch\u1EA1y: mflow serve --jobs" });
        if (req.method === "GET") return send(res, 200, queue.list());
        if (req.method === "POST" && sub === "/api/jobs") return send(res, 202, queue.enqueue(await readBody(req)));
        const j = /^\/api\/jobs\/(J-\d+)$/.exec(sub);
        if (req.method === "DELETE" && j) return send(res, 200, queue.cancel(j[1]));
      }
      if (req.method === "GET" && sub.startsWith("/shots/")) {
        return sendFile(res, safeJoin(path12.join(root2, ".mflow", "shots"), decodeURIComponent(sub.slice("/shots/".length))));
      }
      if (req.method === "GET" && sub.startsWith("/runs/")) {
        return sendFile(res, safeJoin(path12.join(root2, ".mflow", "runs"), decodeURIComponent(sub.slice("/runs/".length))));
      }
      const run = /^\/api\/runs\/(R-[\w-]+)$/.exec(sub);
      if (req.method === "GET" && run) return send(res, 200, readRun(loadProject(root2), run[1]));
      if (req.method === "GET" && (sub === "/api/diff" || sub === "/api/diff.png")) {
        const q = url.searchParams;
        const d = diffVersions(loadProject(root2), q.get("screen"), q.get("a"), q.get("b"), { image: true });
        if (sub.endsWith(".png")) return sendFile(res, d.image);
        const { image, ...rest } = d;
        return send(res, 200, { ...rest, from: { v: d.from.v, capturedAt: d.from.capturedAt, run: d.from.run }, to: { v: d.to.v, capturedAt: d.to.capturedAt, run: d.to.run } });
      }
      if (req.method === "POST" && sub === "/api/notes") return send(res, 201, addNote(loadProject(root2), await readBody(req)));
      const m = /^\/api\/notes\/([A-Za-z0-9-]+)$/.exec(sub);
      if (req.method === "PATCH" && m) return send(res, 200, updateNote(loadProject(root2), m[1], await readBody(req)));
      if (req.method === "DELETE" && m) return send(res, 200, deleteNote(loadProject(root2), m[1]));
      send(res, 404, { error: "not found" });
    } catch (e) {
      send(res, 400, { error: e.message });
    }
  });
  server.on("error", async (e) => {
    if (e.code !== "EADDRINUSE") throw e;
    const base = `http://127.0.0.1:${port}`;
    try {
      const r = await fetch(`${base}/api/projects`, { method: first ? "POST" : "GET", headers: { "content-type": "application/json" }, body: first ? JSON.stringify({ root: first.root }) : void 0 });
      if (!r.ok) throw new Error(await r.text());
      console.log(`Viewer \u0111\xE3 ch\u1EA1y \u1EDF c\u1ED5ng ${port}.${first ? ` M\u1EDF: ${base.replace("127.0.0.1", "localhost")}/p/${first.id}/` : ` M\u1EDF: ${base.replace("127.0.0.1", "localhost")}/`}`);
    } catch {
      console.error(`\u2717 C\u1ED5ng ${port} \u0111ang b\u1EADn. D\xF9ng --port kh\xE1c.`);
      process.exitCode = 1;
    }
  });
  server.listen(port, host, () => {
    const base = `http://${host === "0.0.0.0" ? "localhost" : host}:${port}`;
    console.log(`Meatro Flow viewer: ${base}/  (ch\u1ECDn project)`);
    if (first) console.log(`Project ${first.name}: ${base}/p/${first.id}/`);
    console.log(`${listProjects().length} project trong danh s\xE1ch \xB7 Ctrl+C \u0111\u1EC3 d\u1EEBng`);
    if (jobs) {
      console.log(`Job ch\u1EE5p \u1EA3nh: B\u1EACT${watch ? " \xB7 t\u1EF1 ch\u1EE5p khi s\u1EEDa code" : ""}${devices ? ` \xB7 thi\u1EBFt b\u1ECB: ${Array.isArray(devices) ? devices.join(", ") : devices}` : ""}. M\u1ED7i l\u1EA7n ch\u1EE5p s\u1EBD x\xF3a d\u1EEF li\u1EC7u app tr\xEAn thi\u1EBFt b\u1ECB.`);
      if (host === "0.0.0.0") console.log("L\u01B0u \xFD: m\u1ECDi m\xE1y trong m\u1EA1ng LAN m\u1EDF \u0111\u01B0\u1EE3c viewer \u0111\u1EC1u b\u1EA5m ch\u1EE5p \u0111\u01B0\u1EE3c.");
      if (first) {
        const app = loadProject(first.root).app;
        if (watch && !app.build && app.platform !== "web") console.log("L\u01B0u \xFD: ch\u01B0a khai b\xE1o app.build, --watch s\u1EBD ch\u1EE5p b\u1EA3n app \u0111ang c\xE0i (ch\u01B0a c\xF3 code v\u1EEBa s\u1EEDa).");
      }
    }
  });
  return server;
}

// cli/lib/task.mjs
var import_pngjs2 = __toESM(require_png(), 1);
import fs12 from "node:fs";
import path13 from "node:path";
import { execFileSync as execFileSync5 } from "node:child_process";
var OPEN = ["open", "in_progress"];
var escapeRe2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function grepFiles(root, files, term, limit = 10) {
  const re = new RegExp(`\\b${escapeRe2(term)}\\b`);
  const hits = [];
  for (const f of files) {
    const abs = path13.resolve(root, f);
    if (!fs12.existsSync(abs)) continue;
    fs12.readFileSync(abs, "utf8").split("\n").forEach((text, i) => {
      if (hits.length < limit && re.test(text)) hits.push({ file: f, line: i + 1, text: text.trim() });
    });
  }
  return hits;
}
function grepRepo(root, term, limit = 10) {
  try {
    const out = execFileSync5("git", ["-C", root, "grep", "-n", "-w", "-I", "--", term, ":!.mflow"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\n").filter(Boolean).slice(0, limit).map((l) => {
      const m = /^(.*?):(\d+):(.*)$/.exec(l);
      return m ? { file: m[1], line: Number(m[2]), text: m[3].trim() } : null;
    }).filter(Boolean);
  } catch {
    return [];
  }
}
function toPixels(region, width, height) {
  const x = Math.round(region.x * width), y = Math.round(region.y * height);
  return { x, y, w: Math.max(1, Math.round(region.w * width)), h: Math.max(1, Math.round(region.h * height)) };
}
function renderImages(shotFile, region, outBase) {
  const src = import_pngjs2.PNG.sync.read(fs12.readFileSync(shotFile));
  const { width, height } = src;
  const px = toPixels(region, width, height);
  const padX = Math.max(24, Math.round(px.w * 0.25)), padY = Math.max(24, Math.round(px.h * 0.25));
  const cx = Math.max(0, px.x - padX), cy = Math.max(0, px.y - padY);
  const cw = Math.min(width, px.x + px.w + padX) - cx, ch = Math.min(height, px.y + px.h + padY) - cy;
  const crop = new import_pngjs2.PNG({ width: cw, height: ch });
  import_pngjs2.PNG.bitblt(src, crop, cx, cy, cw, ch, 0, 0);
  const stroke = (img, rx, ry, rw, rh, t = 4) => {
    const put = (x, y) => {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
      const i = (y * img.width + x) * 4;
      img.data[i] = 230;
      img.data[i + 1] = 40;
      img.data[i + 2] = 40;
      img.data[i + 3] = 255;
    };
    for (let k = 0; k < t; k++) {
      for (let x = rx - k; x <= rx + rw + k; x++) {
        put(x, ry - k);
        put(x, ry + rh + k);
      }
      for (let y = ry - k; y <= ry + rh + k; y++) {
        put(rx - k, y);
        put(rx + rw + k, y);
      }
    }
  };
  stroke(src, px.x, px.y, px.w, px.h);
  stroke(crop, px.x - cx, px.y - cy, px.w, px.h, 2);
  fs12.mkdirSync(path13.dirname(outBase), { recursive: true });
  fs12.writeFileSync(`${outBase}.png`, import_pngjs2.PNG.sync.write(src));
  fs12.writeFileSync(`${outBase}.crop.png`, import_pngjs2.PNG.sync.write(crop));
  return { annotated: `${outBase}.png`, crop: `${outBase}.crop.png`, pixels: px, size: { width, height } };
}
function taskContext(project, id) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Kh\xF4ng c\xF3 task ${id}.`);
  const screen = project.screens[note.screen];
  if (!screen) throw new Error(`Task ${id} g\u1EAFn v\u1EDBi m\xE0n "${note.screen}" kh\xF4ng c\xF2n trong b\u1EA3n \u0111\u1ED3 m\xE0n h\xECnh.`);
  const element = note.element ? screen.actions.find((a) => a.id === note.element) ?? { id: note.element, label: null, to: null } : null;
  const p = findPath(project, screen.id);
  const code = [];
  if (element) {
    const hits = grepFiles(project.root, screen.files, element.id);
    code.push(...(hits.length ? hits : grepRepo(project.root, element.id)).map((h) => ({ ...h, match: element.id })));
  }
  const base = screen.parent ?? screen.id;
  if (screen.parent && screen.ready) code.push(...grepFiles(project.root, screen.files, screen.ready).map((h) => ({ ...h, match: screen.ready })));
  const screenHits = grepFiles(project.root, screen.files, screen.tag ?? screenTag(base));
  const markerHits = screenHits.length ? screenHits : grepFiles(project.root, screen.files, base).filter((h) => /mflowScreen/.test(h.text));
  code.push(...markerHits.map((h) => ({ ...h, match: `mflowScreen("${base}")` })));
  const snap = readShots(project)[screen.id];
  const shotFile = snap ? path13.join(project.shotsDir, snap.file) : null;
  let images = null;
  if (shotFile && fs12.existsSync(shotFile)) {
    images = { screenshot: shotFile, capturedAt: snap.capturedAt, version: snap.v };
    const reported = note.shot ? snap.versions.find((x) => x.hash.startsWith(note.shot)) : null;
    if (reported && reported.v !== snap.v && fs12.existsSync(versionPath(project, reported))) {
      images.reported = { version: reported.v, file: versionPath(project, reported), compare: `mflow diff ${screen.id} v${reported.v} v${snap.v}` };
    }
    if (note.region) {
      Object.assign(images, renderImages(shotFile, note.region, path13.join(project.generatedDir, "tasks", note.id)));
      images.regionOnOldShot = Boolean(note.shot && snap.hash && !snap.hash.startsWith(note.shot));
    }
  }
  return {
    task: note,
    screen: {
      id: screen.id,
      name: screen.name,
      group: screen.group,
      files: screen.files,
      deepLink: screen.deepLink,
      requires: screen.requires,
      tag: screen.tag,
      source: screen.source ?? null,
      ...screen.parent ? { parent: screen.parent, state: screen.state, stateName: screen.stateName, description: screen.description, ready: screen.ready } : {}
    },
    element,
    code,
    path: p ? pathToText(project, p) : null,
    apis: snap?.apis ?? null,
    commands: { open: `mflow open ${screen.id}`, capture: `mflow capture ${screen.id}`, resolve: `mflow resolve ${note.id} "<\u0111\xE3 s\u1EEDa g\xEC>"` },
    images
  };
}
function nextTask(project, { screen, type } = {}) {
  const rank = (s) => s === "in_progress" ? 0 : 1;
  return project.notes.filter((n) => OPEN.includes(n.status) && (!screen || n.screen === screen) && (!type || n.type === type)).sort((a, b) => rank(a.status) - rank(b.status) || String(a.created).localeCompare(String(b.created)))[0] ?? null;
}
function resolveTask(project, id, resolution, author) {
  const note = project.notes.find((n) => n.id === id);
  if (!note) throw new Error(`Kh\xF4ng c\xF3 task ${id}.`);
  if (!resolution || !String(resolution).trim()) throw new Error("C\u1EA7n m\xF4 t\u1EA3 \u0111\xE3 s\u1EEDa g\xEC.");
  note.status = "review";
  note.resolution = String(resolution).trim();
  note.resolvedBy = author || process.env.USER || "agent";
  note.updated = (/* @__PURE__ */ new Date()).toISOString().slice(0, 19) + "Z";
  saveNotes(project, project.notes);
  return note;
}
var TYPE_VI = { bug: "L\u1ED7i", design: "Thi\u1EBFt k\u1EBF", copy: "N\u1ED9i dung ch\u1EEF", question: "C\xE2u h\u1ECFi" };
function taskToMarkdown(ctx, root) {
  const { task: t, screen: s, element: e, images } = ctx;
  const rel = (f) => path13.relative(root, f);
  const L = [];
  L.push(`# ${t.id} \xB7 ${TYPE_VI[t.type] ?? t.type} \xB7 ${t.status}`);
  L.push("", `**C\u1EA7n s\u1EEDa:** ${t.text}`, "");
  L.push(`- M\xE0n h\xECnh: ${s.name} (\`${s.id}\`, view g\u1ED1c \`${s.tag ?? screenTag(s.id)}\`)`);
  if (s.source) L.push(`- Khai b\xE1o m\xE0n (n\xFAt, tr\u1EA1ng th\xE1i, ready): \`${s.source}\``);
  if (ctx.apis?.length) L.push(`- API c\u1EE7a m\xE0n (mock): ${ctx.apis.map((a) => `${a.method} ${a.path} \u2192 ${a.mock ? `\`${a.mock}\`` : "ch\u01B0a c\xF3 mock"}`).join(", ")}`);
  if (s.parent) {
    L.push(`- Tr\u1EA1ng th\xE1i: "${s.stateName}" c\u1EE7a m\xE0n \`${s.parent}\`${s.description ? `: ${s.description}` : ""}. Ch\u1EC9 s\u1EEDa ph\u1EA7n giao di\u1EC7n c\u1EE7a tr\u1EA1ng th\xE1i n\xE0y, kh\xF4ng l\xE0m h\u1ECFng tr\u1EA1ng th\xE1i kh\xE1c c\u1EE7a m\xE0n.`);
    if (s.requires?.length) L.push(`- D\u1EEF li\u1EC7u c\u1EE7a tr\u1EA1ng th\xE1i: ${s.requires.map((r) => `\`${r}\``).join(", ")}`);
    if (s.ready) L.push(`- Ph\u1EA7n t\u1EED ch\u1EC9 c\xF3 \u1EDF tr\u1EA1ng th\xE1i n\xE0y: \`${s.ready}\``);
  }
  if (e) L.push(`- Ph\u1EA7n t\u1EED: ${e.label ? `"${e.label}" ` : ""}\`${e.id}\`${e.to ? ` (m\u1EDF m\xE0n \`${e.to}\`)` : ""}`);
  L.push(`- Ng\u01B0\u1EDDi b\xE1o: ${t.author}, l\xFAc ${t.created}`);
  if (t.resolution) L.push(`- \u0110\xE3 s\u1EEDa tr\u01B0\u1EDBc \u0111\xF3: ${t.resolution}`);
  L.push("", "## V\u1ECB tr\xED trong code");
  if (ctx.code.length) for (const c of ctx.code) L.push(`- \`${c.file}:${c.line}\` ${c.match}: \`${c.text.slice(0, 140)}\``);
  else L.push(`- Kh\xF4ng t\xECm th\u1EA5y id trong code. Files khai b\xE1o c\u1EE7a m\xE0n: ${s.files.map((f) => `\`${f}\``).join(", ") || "(ch\u01B0a khai b\xE1o)"}`);
  if (images) {
    L.push("", "## \u1EA2nh");
    if (images.crop) {
      L.push(`- V\xF9ng c\u1EA7n s\u1EEDa (\u1EA3nh c\u1EAFt): \`${rel(images.crop)}\``);
      L.push(`- To\xE0n m\xE0n c\xF3 khung \u0111\u1ECF: \`${rel(images.annotated)}\``);
      L.push(`- V\xF9ng: x=${images.pixels.x}, y=${images.pixels.y}, r\u1ED9ng ${images.pixels.w}, cao ${images.pixels.h} px tr\xEAn \u1EA3nh ${images.size.width}\xD7${images.size.height}`);
      if (images.regionOnOldShot) L.push("- L\u01B0u \xFD: v\xF9ng \u0111\u01B0\u1EE3c khoanh tr\xEAn \u1EA3nh c\u0169; m\xE0n \u0111\xE3 \u0111\u01B0\u1EE3c ch\u1EE5p l\u1EA1i sau \u0111\xF3, v\u1ECB tr\xED c\xF3 th\u1EC3 l\u1EC7ch.");
      if (images.reported) L.push(`- \u1EA2nh l\xFAc b\xE1o (v${images.reported.version}): \`${rel(images.reported.file)}\`, so v\u1EDBi b\u1EA3n hi\u1EC7n t\u1EA1i: \`${images.reported.compare}\``);
    } else {
      L.push(`- \u1EA2nh m\xE0n h\xECnh: \`${rel(images.screenshot)}\` (task kh\xF4ng khoanh v\xF9ng)`);
    }
  } else {
    L.push("", "## \u1EA2nh", `- M\xE0n ch\u01B0a c\xF3 \u1EA3nh. Ch\u1EA1y \`${ctx.commands.capture}\` \u0111\u1EC3 ch\u1EE5p.`);
  }
  L.push("", "## C\xE1ch t\u1EDBi m\xE0n h\xECnh", ctx.path ?? "Kh\xF4ng c\xF3 \u0111\u01B0\u1EDDng v\xE0o m\xE0n n\xE0y.");
  L.push("", "## Sau khi s\u1EEDa");
  L.push(`1. \`mflow validate --code\``);
  L.push(`2. \`${ctx.commands.capture}\` (c\u1EA7n thi\u1EBFt b\u1ECB; x\xF3a d\u1EEF li\u1EC7u app)`);
  L.push(`3. \`${ctx.commands.resolve}\``);
  return L.join("\n");
}

// cli/mflow.mjs
var HELP = `mflow: b\u1EA3n \u0111\u1ED3 m\xE0n h\xECnh cho app Android, iOS v\xE0 web, d\xF9ng Maestro

C\xE1ch d\xF9ng: mflow <l\u1EC7nh> [tham s\u1ED1] [--dir <th\u01B0 m\u1EE5c app>]

  init --platform android|ios --app-id <id> [--name <t\xEAn>] [--no-skill]
  init --platform web --url <http://localhost:5173> [--name <t\xEAn>]
                               T\u1EA1o .mflow/ v\xE0 c\xE0i Claude Code skill v\xE0o .claude/skills/
  validate [<m\xE0n...>] [--code] Ki\u1EC3m tra b\u1EA3n \u0111\u1ED3 m\xE0n h\xECnh; --code \u0111\u1ED1i chi\u1EBFu id trong source code.
                               C\xF3 <m\xE0n>: m\u1ECDi l\u1ED7i + c\u1EA3nh b\xE1o c\u1EE7a ri\xEAng c\xE1c m\xE0n \u0111\xF3 (g\u1ECDn cho app l\u1EDBn)
  status                       T\xF3m t\u1EAFt: l\u01B0\u1EE3t ch\u1EE5p g\u1EA7n nh\u1EA5t (l\u1ED7i), task ch\u1EDD QC/\u0111ang m\u1EDF, m\xE0n c\u1EA7n ch\u1EE5p l\u1EA1i, l\u1ED7i b\u1EA3n \u0111\u1ED3
  show <m\xE0n>                   M\u1ED9t m\xE0n: file khai b\xE1o, \u0111\u01B0\u1EDDng \u0111i, v\xE0o t\u1EEB \u0111\xE2u, n\xFAt, tr\u1EA1ng th\xE1i, \u1EA3nh, task
  split [--by-group]           T\xE1ch kh\u1ED1i screens: trong screens.yaml th\xE0nh .mflow/screens/<id>.yaml
  path <m\xE0n>  [--yaml]         In \u0111\u01B0\u1EDDng \u0111i t\u1EDBi m\xE0n h\xECnh (d\u1EA1ng ch\u1EEF ho\u1EB7c flow Maestro)
  open <m\xE0n>  [--device <id>]  Ch\u1EA1y app t\u1EDBi m\xE0n h\xECnh \u0111\xF3 r\u1ED3i d\u1EEBng \u0111\u1EC3 thao t\xE1c tay
              [--record <b\u1ED9>]  (c\xF3 app.mock) ghi API th\u1EADt \u0111i qua v\xE0o .mflow/mocks/<b\u1ED9>/
  mock                         C\xE1c b\u1ED9 mock API, API trong m\u1ED7i b\u1ED9 v\xE0 subflow d\xF9ng n\xF3
  mock serve [--port N]        Ch\u1EA1y server mock \u0111\u1EC3 th\u1EED tay (app g\u1ECDi <\u0111\u1ECBa ch\u1EC9>/_mflow/<b\u1ED9>/...)
  mock record <b\u1ED9> [--target <API th\u1EADt>]   Server ghi: app g\u1ECDi qua n\xF3, response l\u01B0u v\xE0o b\u1ED9
  capture <m\xE0n...> | --stale | --changed [--base <ref>] | --all   [--label "<t\xEAn l\u01B0\u1EE3t>"] [--build]
                               Ch\u1EA1y t\u1EDBi t\u1EEBng m\xE0n, ch\u1EE5p \u1EA3nh, so v\u1EDBi phi\xEAn b\u1EA3n tr\u01B0\u1EDBc. M\u1ED7i l\u1EA7n l\xE0 m\u1ED9t l\u01B0\u1EE3t (run).
                               --stale: ch\u1EC9 m\xE0n c\u1EA7n ch\u1EE5p l\u1EA1i (s\u1EEDa code sau l\u1EA7n ch\u1EE5p, ch\u01B0a c\xF3 \u1EA3nh, l\u01B0\u1EE3t tr\u01B0\u1EDBc l\u1ED7i,
                               dev b\xE1o \u0111\xE3 s\u1EEDa). --all: ch\u1EE5p l\u1EA1i t\u1EA5t c\u1EA3. --build: ch\u1EA1y app.build tr\u01B0\u1EDBc.
                               M\xE0n d\u1ECDc \u0111\u01B0\u1EDDng \u0111\u01B0\u1EE3c ch\u1EE5p chung m\u1ED9t flow; c\u1EA3 l\u01B0\u1EE3t ch\u1EC9 g\u1ECDi Maestro m\u1ED9t l\u1EA7n m\u1ED7i m\xE1y.
                               [--device <id>] [--devices auto|id1,id2] chia flow cho nhi\u1EC1u m\xE1y ch\u1EA1y song song
                               [--workers N] app web: N tr\xECnh duy\u1EC7t headless song song (m\u1EB7c \u0111\u1ECBnh 4)
                               [--verbose] in c\u1EA3 log Maestro/build (m\u1EB7c \u0111\u1ECBnh ch\u1EC9 in k\u1EBFt qu\u1EA3 t\u1EEBng m\xE0n v\xE0 d\xF2ng l\u1ED7i)
                               [--dry-run] ch\u1EC9 in m\xE0n n\xE0o s\u1EBD ch\u1EE5p, g\u1ED9p th\xE0nh flow n\xE0o (kh\xF4ng ch\u1EA1y Maestro)
  runs [<R-id>]                Danh s\xE1ch l\u01B0\u1EE3t ch\u1EA1y, ho\u1EB7c chi ti\u1EBFt m\u1ED9t l\u01B0\u1EE3t (m\xE0n n\xE0o \u0111\u1ED5i/l\u1ED7i)
  versions <m\xE0n>               C\xE1c phi\xEAn b\u1EA3n \u1EA3nh c\u1EE7a m\xE0n (v1, v2, ...) v\xE0 l\u01B0\u1EE3t ch\u1EA1y t\u1EA1o ra
  diff <m\xE0n> [<vA>] [<vB>]     So 2 phi\xEAn b\u1EA3n (m\u1EB7c \u0111\u1ECBnh: b\u1EA3n tr\u01B0\u1EDBc v\u1EDBi b\u1EA3n hi\u1EC7n t\u1EA1i),
                               xu\u1EA5t \u1EA3nh diff t\xF4 \u0111\u1ECF v\xF9ng kh\xE1c
  note <m\xE0n> "<n\u1ED9i dung>" [--element <id n\xFAt>] [--region x,y,w,h] [--type bug|design|copy|question] [--author <t\xEAn>]
                               --region: v\xF9ng khoanh tr\xEAn \u1EA3nh, t\u1EC9 l\u1EC7 0..1 (vd 0.1,0.6,0.8,0.1)
  notes [--screen <m\xE0n>] [--status <tr\u1EA1ng th\xE1i>]
  note-status <N-id> <${NOTE_STATUSES.join("|")}>

  D\xE0nh cho agent (th\xEAm --json \u0111\u1EC3 nh\u1EADn JSON):
  task <N-id>                  Ng\u1EEF c\u1EA3nh \u0111\u1EA7y \u0111\u1EE7: n\u1ED9i dung, file:d\xF2ng trong code, \u0111\u01B0\u1EDDng \u0111i,
                               \u1EA3nh c\xF3 khung v\xF9ng l\u1ED7i + \u1EA3nh c\u1EAFt \u0111\xFAng v\xF9ng c\u1EA7n s\u1EEDa
  next [--screen <m\xE0n>] [--type <lo\u1EA1i>]
                               Task ti\u1EBFp theo c\u1EA7n l\xE0m (\u0111ang l\xE0m tr\u01B0\u1EDBc, r\u1ED3i m\u1EDF; c\u0169 tr\u01B0\u1EDBc)
  resolve <N-id> "<\u0111\xE3 s\u1EEDa g\xEC>" Ghi c\xE1ch s\u1EEDa, chuy\u1EC3n task sang review \u0111\u1EC3 ng\u01B0\u1EDDi b\xE1o ki\u1EC3m tra

  graph [--out <file>]         Xu\u1EA5t JSON \u0111\u1EA7y \u0111\u1EE7 (m\xE0n, chuy\u1EC3n m\xE0n, \u1EA3nh, ghi ch\xFA, c\u1EA3nh b\xE1o)
  serve [--port 4600] [--host 127.0.0.1] [--jobs] [--watch] [--devices auto|id,...] [--workers N]
                               M\u1EDF web viewer cho m\u1ECDi project tr\xEAn m\xE1y (trang / \u0111\u1EC3 ch\u1ECDn project).
                               Ch\u1EA1y trong th\u01B0 m\u1EE5c app th\xEC app \u0111\xF3 \u0111\u01B0\u1EE3c th\xEAm v\xE0o danh s\xE1ch v\xE0 m\u1EDF s\u1EB5n.
                               --jobs: cho ph\xE9p b\u1EA5m "Ch\u1EE5p l\u1EA1i" tr\xEAn viewer (h\xE0ng \u0111\u1EE3i job; c\xE1c project ch\u1EE5p l\u1EA7n l\u01B0\u1EE3t);
                               --watch: t\u1EF1 ch\u1EE5p m\xE0n b\u1ECB \u1EA3nh h\u01B0\u1EDFng m\u1ED7i khi s\u1EEDa code (build tr\u01B0\u1EDBc n\u1EBFu c\xF3 app.build)
  projects [add <th\u01B0 m\u1EE5c> | remove <id|th\u01B0 m\u1EE5c>]
                               Danh s\xE1ch project m\xE0 viewer cho ch\u1ECDn (l\u01B0u \u1EDF ~/.config/meatro-flow/projects.json)
`;
var NOISY_KEEP = /fail|error|exception|✗|not found|timed? ?out/i;
async function main(argv) {
  const { values: o, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: "string" },
      platform: { type: "string" },
      "app-id": { type: "string" },
      url: { type: "string" },
      name: { type: "string" },
      "no-skill": { type: "boolean" },
      code: { type: "boolean" },
      yaml: { type: "boolean" },
      device: { type: "string" },
      all: { type: "boolean" },
      changed: { type: "boolean" },
      base: { type: "string" },
      element: { type: "string" },
      region: { type: "string" },
      type: { type: "string" },
      author: { type: "string" },
      screen: { type: "string" },
      status: { type: "string" },
      out: { type: "string" },
      port: { type: "string" },
      label: { type: "string" },
      stale: { type: "boolean" },
      build: { type: "boolean" },
      devices: { type: "string" },
      workers: { type: "string" },
      jobs: { type: "boolean" },
      watch: { type: "boolean" },
      host: { type: "string" },
      json: { type: "boolean" },
      verbose: { type: "boolean", short: "v" },
      "dry-run": { type: "boolean" },
      "by-group": { type: "boolean" },
      record: { type: "string" },
      target: { type: "string" },
      help: { type: "boolean", short: "h" }
    }
  });
  const [cmd, ...args] = positionals;
  if (!cmd || o.help) return console.log(HELP);
  const project = () => requireProject(o.dir);
  const need = (v, msg) => {
    if (!v) throw new Error(msg);
    return v;
  };
  const out = (data, text) => console.log(o.json ? JSON.stringify(data, null, 2) : text());
  switch (cmd) {
    case "init":
      return init(o);
    case "validate": {
      const p = project();
      let issues = validate(p, { code: o.code });
      let hidden = 0;
      if (args.length) {
        for (const a of args) if (!p.screens[a]) throw new Error(`Kh\xF4ng c\xF3 m\xE0n "${a}".`);
        const base = (id) => p.screens[id]?.parent ?? id;
        const want = new Set(args.map(base));
        const keep = issues.filter((i) => i.level === "error" || i.screen && want.has(base(i.screen)));
        hidden = issues.length - keep.length;
        issues = keep;
      }
      if (o.json) console.log(JSON.stringify({ ok: !issues.some((i) => i.level === "error"), issues, hiddenWarnings: hidden }, null, 2));
      else {
        printIssues(issues);
        if (hidden) console.log(`(${hidden} c\u1EA3nh b\xE1o c\u1EE7a m\xE0n kh\xE1c kh\xF4ng in; ch\u1EA1y mflow validate kh\xF4ng tham s\u1ED1 \u0111\u1EC3 xem h\u1EBFt)`);
      }
      if (issues.some((i) => i.level === "error")) process.exitCode = 1;
      return;
    }
    case "path": {
      const p = project();
      const id = need(args[0], "C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow path <m\xE0n>");
      const found = findPath(p, id);
      if (!found) throw new Error(`M\xE0n "${id}" kh\xF4ng c\xF3 \u0111\u01B0\u1EDDng v\xE0o.`);
      if (o.yaml) return console.log(buildFlow(p, found));
      return out({ screen: id, text: pathToText(p, found), start: found.start, hops: found.hops.map((h) => ({ from: h.from, action: h.action.id, label: h.action.label, to: h.to })) }, () => pathToText(p, found));
    }
    case "open":
      return openScreen(project(), need(args[0], "C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow open <m\xE0n>"), { device: o.device, record: o.record, target: o.target });
    case "mock":
      return mockCmd(project(), args, o);
    case "status": {
      const st = projectStatus(project());
      return out(st, () => statusToText(st));
    }
    case "show": {
      const d = describeScreen(project(), need(args[0], "C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow show <m\xE0n>"));
      return out(d, () => screenToText(d));
    }
    case "split": {
      const p = project();
      const files = splitScreens(p, { byGroup: o["by-group"] });
      if (!files.length) return console.log("screens.yaml kh\xF4ng c\xF2n kh\u1ED1i screens:, kh\xF4ng c\xF3 g\xEC \u0111\u1EC3 t\xE1ch.");
      console.log(`\u2713 T\xE1ch ${files.length} m\xE0n ra ${path14.relative(p.root, p.screensDir)}/ (screens.yaml gi\u1EEF app v\xE0 subflows).`);
      return;
    }
    case "capture": {
      const p = project();
      let ids = args;
      if (o.all) ids = Object.keys(p.screens);
      if (o.stale) {
        const st = staleScreens(p);
        ids = [.../* @__PURE__ */ new Set([...ids, ...Object.keys(st)])];
        if (!ids.length) return console.log("Kh\xF4ng c\xF3 m\xE0n n\xE0o c\u1EA7n ch\u1EE5p l\u1EA1i.");
        for (const [id, why] of Object.entries(st)) console.log(`\u2022 ${id}: ${why.join("; ")}`);
      }
      if (o.changed) {
        ids = [.../* @__PURE__ */ new Set([...ids, ...changedScreens(p, o.base)])];
        if (!ids.length) return console.log("Kh\xF4ng c\xF3 m\xE0n h\xECnh n\xE0o b\u1ECB \u1EA3nh h\u01B0\u1EDFng b\u1EDFi thay \u0111\u1ED5i hi\u1EC7n t\u1EA1i.");
        console.log(`M\xE0n b\u1ECB \u1EA3nh h\u01B0\u1EDFng: ${ids.join(", ")}`);
      }
      need(ids.length, "C\u1EA7n t\xEAn m\xE0n h\xECnh, --stale, --changed ho\u1EB7c --all.");
      if (o["dry-run"]) {
        const { flows, skipped } = planFlows(p, ids);
        if (o.json) return console.log(JSON.stringify({ flows: flows.map((f) => ({ target: f.target, screens: f.screens })), skipped }, null, 2));
        console.log(`${[...new Set(ids)].length} m\xE0n \u2192 ${flows.length} flow:`);
        for (const f of flows) console.log(`  ${f.screens.join(", ")}`);
        for (const s of skipped) console.log(`\u2717 ${s.screen}: ${s.error}`);
        return;
      }
      const print = o.json ? (l) => console.error(l) : (l) => console.log(l);
      const trigger = `capture ${o.all ? "--all" : o.stale ? "--stale" : o.changed ? `--changed${o.base ? ` --base ${o.base}` : ""}` : ids.join(" ")}`;
      const devices = o.devices === "auto" ? detectDevices(p.app.platform) : o.devices ? o.devices.split(",") : o.device ? [o.device] : null;
      if (o.devices === "auto") print(`Thi\u1EBFt b\u1ECB: ${devices.length ? devices.join(", ") : "kh\xF4ng th\u1EA5y, d\xF9ng m\xE1y m\u1EB7c \u0111\u1ECBnh"}`);
      const ctl = new AbortController();
      process.once("SIGINT", () => {
        print("\n\u0110ang h\u1EE7y\u2026");
        ctl.abort();
      });
      const run = await capture(p, ids, {
        label: o.label,
        trigger,
        build: o.build,
        devices: devices?.length ? devices : null,
        workers: o.workers ? Number(o.workers) : void 0,
        // Mặc định chỉ in kết quả từng màn; log Maestro/build chỉ in dòng báo lỗi (--verbose để xem hết).
        // Log đầy đủ của màn lỗi vẫn nằm trong .mflow/runs/<lượt>/.
        signal: ctl.signal,
        onLog: (line, lane, src) => {
          if ((src === "maestro" || src === "shell") && !o.verbose && !NOISY_KEEP.test(line)) return;
          print(lane && (devices?.length > 1 || p.app.platform === "web" || lane === "build") ? `[${lane}] ${line}` : line);
        }
      });
      const failed = run.results.filter((r) => r.status === "failed");
      if (failed.length) process.exitCode = 1;
      const { pending, current, ...clean } = run;
      if (o.json) return console.log(JSON.stringify({ ok: !failed.length, ...clean }, null, 2));
      const c = run.counts;
      console.log(`
L\u01B0\u1EE3t ${run.id}: ${c.total - c.failed}/${c.total} m\xE0n ch\u1EE5p \u0111\u01B0\u1EE3c (${run.plan.flows} flow) \xB7 ${c.changed} \u0111\u1ED5i \xB7 ${c.new} m\u1EDBi \xB7 ${c.same} gi\u1EEF nguy\xEAn${c.failed ? ` \xB7 ${c.failed} l\u1ED7i (${failed.map((r) => r.screen).join(", ")})` : ""}.`);
      const flaky = run.results.filter((r) => r.retried && r.status !== "failed").map((r) => r.screen);
      if (flaky.length) console.log(`\u21BB Ch\u1EADp ch\u1EDDn (l\u1EA7n \u0111\u1EA7u l\u1ED7i, ch\u1EA1y l\u1EA1i th\xEC qua): ${flaky.join(", ")}. Xem API c\u1EE7a c\xE1c m\xE0n n\xE0y ho\u1EB7c t\u0103ng timeout.`);
      console.log(`Xem: mflow runs ${run.id}`);
      return;
    }
    case "runs": {
      const p = project();
      if (args[0]) {
        const r = readRun(p, args[0]);
        return out(r, () => [
          `${r.id}${r.label ? ` \xB7 ${r.label}` : ""} \xB7 ${new Date(r.startedAt).toLocaleString("vi-VN")}${r.git ? ` \xB7 ${r.git.branch}@${r.git.commit}${r.git.dirty ? "*" : ""}` : ""}${r.device ? ` \xB7 ${r.device}` : ""}`,
          `  ${r.trigger ?? ""}`,
          ...r.results.map((x) => {
            const head = { new: "+ m\u1EDBi   ", changed: "~ \u0111\u1ED5i   ", same: "= gi\u1EEF   ", failed: "\u2717 l\u1ED7i   " }[x.status] + x.screen;
            if (x.status === "failed") return `${head}: ${x.error}${x.failure?.step ? `
           step: ${x.failure.step}` : ""}`;
            if (x.status === "changed") return `${head}: v${x.from} \u2192 v${x.v} (${((x.diff?.ratio ?? 0) * 100).toFixed(2)}% pixel kh\xE1c)  mflow diff ${x.screen} v${x.from} v${x.v}`;
            return `${head}: v${x.v}`;
          })
        ].join("\n"));
      }
      const list = listRuns(p, 30);
      return out(list.map(({ results, ...r }) => r), () => list.length ? list.map((r) => {
        const c = r.counts ?? {};
        return `${r.id}  ${new Date(r.startedAt).toLocaleString("vi-VN")}  ${c.total} m\xE0n \xB7 ${c.changed} \u0111\u1ED5i \xB7 ${c.new} m\u1EDBi \xB7 ${c.failed} l\u1ED7i${r.git ? `  ${r.git.branch}@${r.git.commit}` : ""}${r.label ? `  \u201C${r.label}\u201D` : ""}`;
      }).join("\n") : "Ch\u01B0a c\xF3 l\u01B0\u1EE3t ch\u1EA1y n\xE0o. Ch\u1EA1y: mflow capture --all");
    }
    case "versions": {
      const p = project();
      const id = need(args[0], "C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow versions <m\xE0n>");
      const e = readShots(p)[id];
      if (!e) return out([], () => `M\xE0n "${id}" ch\u01B0a c\xF3 \u1EA3nh. Ch\u1EA1y: mflow capture ${id}`);
      return out(e.versions, () => e.versions.map((x) => `v${x.v}${x.v === e.v ? " (hi\u1EC7n t\u1EA1i)" : ""}  ${new Date(x.capturedAt).toLocaleString("vi-VN")}  ${x.run ?? "-"}${x.commit ? `  @${x.commit}` : ""}${x.diff ? `  ${(x.diff.ratio * 100).toFixed(2)}% kh\xE1c b\u1EA3n tr\u01B0\u1EDBc` : ""}
     ${path14.join(".mflow/shots", x.file)}`).join("\n"));
    }
    case "diff": {
      const p = project();
      const d = diffVersions(p, need(args[0], "C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow diff <m\xE0n> [vA] [vB]"), args[1], args[2]);
      const rel = (f) => path14.relative(process.cwd(), f);
      return out({ ...d, from: { ...d.from, path: rel(path14.join(p.shotsDir, d.from.file)) }, to: { ...d.to, path: rel(path14.join(p.shotsDir, d.to.file)) }, image: rel(d.image) }, () => [
        `${d.screen}: v${d.from.v} \u2192 v${d.to.v} \xB7 ${(d.ratio * 100).toFixed(2)}% pixel kh\xE1c${d.sizeChanged ? " \xB7 k\xEDch th\u01B0\u1EDBc \u1EA3nh kh\xE1c nhau" : ""}`,
        d.box ? `V\xF9ng kh\xE1c: x=${d.box.x}, y=${d.box.y}, w=${d.box.w}, h=${d.box.h} (t\u1EC9 l\u1EC7 0..1)` : "Kh\xF4ng c\xF3 v\xF9ng kh\xE1c.",
        `\u1EA2nh diff (\u0111\u1ECF = kh\xE1c): ${rel(d.image)}`,
        `Tr\u01B0\u1EDBc: ${rel(path14.join(p.shotsDir, d.from.file))}`,
        `Sau:   ${rel(path14.join(p.shotsDir, d.to.file))}`
      ].join("\n"));
    }
    case "note": {
      const n = addNote(project(), {
        screen: need(args[0], 'C\u1EA7n t\xEAn m\xE0n h\xECnh: mflow note <m\xE0n> "<n\u1ED9i dung>"'),
        text: need(args.slice(1).join(" "), "C\u1EA7n n\u1ED9i dung ghi ch\xFA."),
        element: o.element,
        type: o.type,
        author: o.author,
        region: o.region
      });
      return out(n, () => `\u0110\xE3 t\u1EA1o ${n.id} cho m\xE0n ${n.screen}.`);
    }
    case "notes": {
      const p = project();
      const list = p.notes.filter((n) => (!o.screen || n.screen === o.screen) && (!o.status || n.status === o.status));
      if (o.json) return console.log(JSON.stringify(list, null, 2));
      if (!list.length) return console.log("Kh\xF4ng c\xF3 ghi ch\xFA n\xE0o.");
      for (const n of list) {
        const found = p.screens[n.screen] && findPath(p, n.screen);
        console.log(`${n.id} [${n.status}] ${n.type} \xB7 ${n.screen}${n.element ? ` \u203A ${n.element}` : ""} \xB7 ${n.author}`);
        console.log(`   ${n.text}`);
        if (found) console.log(`   C\xE1ch t\u1EDBi: ${pathToText(p, found)}  (mflow open ${n.screen})`);
      }
      return;
    }
    case "note-status": {
      const n = setNoteStatus(project(), need(args[0], "C\u1EA7n id ghi ch\xFA."), need(args[1], "C\u1EA7n tr\u1EA1ng th\xE1i."));
      return out(n, () => `${n.id} \u2192 ${n.status}`);
    }
    case "task": {
      const p = project();
      const ctx = taskContext(p, need(args[0], "C\u1EA7n id task: mflow task N-1"));
      return out(ctx, () => taskToMarkdown(ctx, p.root));
    }
    case "next": {
      const p = project();
      const n = nextTask(p, { screen: o.screen, type: o.type });
      if (!n) return out(null, () => "Kh\xF4ng c\xF2n task n\xE0o \u0111ang m\u1EDF.");
      const ctx = taskContext(p, n.id);
      return out(ctx, () => taskToMarkdown(ctx, p.root));
    }
    case "resolve": {
      const n = resolveTask(project(), need(args[0], "C\u1EA7n id task."), args.slice(1).join(" "), o.author);
      return out(n, () => `${n.id} \u2192 review. Ng\u01B0\u1EDDi b\xE1o s\u1EBD ki\u1EC3m tra l\u1EA1i tr\xEAn viewer.`);
    }
    case "graph": {
      const json = JSON.stringify(buildGraph(project()), null, 2);
      if (o.out) fs13.writeFileSync(o.out, json + "\n");
      else console.log(json);
      return;
    }
    case "projects": {
      const [sub, dir] = args;
      if (sub === "add") {
        const p = addProject(dir ?? o.dir ?? ".");
        return out(p, () => `\u2713 ${p.name} (${p.id}) \xB7 ${p.root}`);
      }
      if (sub === "remove" || sub === "rm") {
        const p = removeProject(need(dir, "C\u1EA7n id ho\u1EB7c th\u01B0 m\u1EE5c: mflow projects remove <id>"));
        return out(p, () => `\u2713 \u0110\xE3 b\u1ECF ${p.name} kh\u1ECFi danh s\xE1ch (d\u1EEF li\u1EC7u .mflow/ v\u1EABn gi\u1EEF nguy\xEAn).`);
      }
      if (sub) throw new Error(`Kh\xF4ng r\xF5: mflow projects ${sub}. D\xF9ng add ho\u1EB7c remove.`);
      const list = listProjects();
      return out(list, () => list.length ? list.map((p) => `${p.missing ? "\u2717" : "\u2022"} ${p.id.padEnd(20)} ${p.name}  ${p.root}${p.missing ? "  (kh\xF4ng c\xF2n .mflow/)" : ""}`).join("\n") + `

${configDir()}/projects.json` : 'Ch\u01B0a c\xF3 project. Ch\u1EA1y "mflow projects add <th\u01B0 m\u1EE5c app>" ho\u1EB7c "mflow init".');
    }
    case "serve": {
      const root = findProjectRoot(o.dir ?? process.cwd());
      if (!root && o.dir) throw new Error(`Kh\xF4ng th\u1EA5y .mflow/screens.yaml trong ${o.dir}.`);
      return serve(root, {
        port: Number(o.port ?? 4600),
        host: o.host ?? "127.0.0.1",
        jobs: o.jobs || o.watch,
        watch: o.watch,
        devices: o.devices === "auto" ? "auto" : o.devices ? o.devices.split(",") : o.device ? [o.device] : null,
        workers: o.workers ? Number(o.workers) : null
      });
    }
    default:
      throw new Error(`L\u1EC7nh kh\xF4ng h\u1EE3p l\u1EC7: ${cmd}

${HELP}`);
  }
}
function printIssues(issues) {
  if (!issues.length) return console.log("\u2713 Kh\xF4ng c\xF3 l\u1ED7i.");
  for (const i of issues) console.log(`${i.level === "error" ? "\u2717 l\u1ED7i " : "! c\u1EA3nh b\xE1o"} ${i.screen ? `[${i.screen}] ` : ""}${i.message}${i.file && !i.file.endsWith("screens.yaml") ? `  (${i.file})` : ""}`);
  const e = issues.filter((i) => i.level === "error").length;
  console.log(`
${e} l\u1ED7i, ${issues.length - e} c\u1EA3nh b\xE1o.`);
}
function init(o) {
  const root = path14.resolve(o.dir ?? process.cwd());
  const mflowDir = path14.join(root, ".mflow");
  const platform = o.platform ?? "android";
  if (!["android", "ios", "web"].includes(platform)) throw new Error("--platform ph\u1EA3i l\xE0 android, ios ho\u1EB7c web.");
  const web = platform === "web";
  if (web && !o.url) throw new Error("App web c\u1EA7n --url (trang m\u1EDF \u0111\u1EA7u ti\xEAn, vd http://localhost:5173).");
  const appId = o["app-id"] ?? "com.example.app";
  const fill = (s) => (web ? s.replace(/^( *)id: __APP_ID__.*$/m, `$1url: ${o.url}   # trang m\u1EDF \u0111\u1EA7u ti\xEAn (dev server ho\u1EB7c staging)
$1# screenSize: 1280x800   # c\u1EE1 tr\xECnh duy\u1EC7t khi ch\u1EE5p (m\u1EB7c \u0111\u1ECBnh 1024x768)`).replace(/^appId: __APP_ID__$/m, `url: ${o.url}`) : s).replaceAll("__APP_ID__", appId).replaceAll("__PLATFORM__", platform).replaceAll("__APP_NAME__", o.name ?? path14.basename(root));
  const tpl = TEMPLATES_DIR;
  const files = [
    ["screens.yaml", "screens.yaml"],
    ["screens/home.yaml", "screens/home.yaml"],
    ["notes.yaml", "notes.yaml"],
    ["subflows/login.yaml", "subflows/login.yaml"],
    ["gitignore", ".gitignore"]
  ];
  for (const [src, dst] of files) {
    const target = path14.join(mflowDir, dst);
    if (fs13.existsSync(target)) {
      console.log(`- gi\u1EEF nguy\xEAn ${path14.relative(root, target)}`);
      continue;
    }
    fs13.mkdirSync(path14.dirname(target), { recursive: true });
    fs13.writeFileSync(target, fill(fs13.readFileSync(path14.join(tpl, src), "utf8")));
    console.log(`+ ${path14.relative(root, target)}`);
  }
  if (IS_PLUGIN) {
    console.log("- skill meatro-flow \u0111\xE3 c\xF3 qua plugin Claude Code, kh\xF4ng ch\xE9p v\xE0o .claude/skills/");
  } else if (!o["no-skill"]) {
    const dst = path14.join(root, ".claude", "skills", "meatro-flow");
    fs13.cpSync(SKILL_DIR, dst, { recursive: true });
    console.log(`+ ${path14.relative(root, dst)}/ (Claude Code skill)`);
  }
  try {
    addProject(root);
  } catch {
  }
  console.log(`
Ti\u1EBFp theo:
  1. Th\xEAm SDK: ${{
    android: `copy ${path14.join(SDK_DIR, "android/meatroflow/src/main/java/dev/meatroflow/MeatroFlow.kt")} v\xE0o app`,
    ios: `th\xEAm Swift package ${path14.join(SDK_DIR, "ios")}`,
    web: `copy ${path14.join(SDK_DIR, "web/meatroflow.js")} (v\xE0 meatroflow.d.ts n\u1EBFu d\xF9ng TypeScript) v\xE0o src/`
  }[platform]}.
  2. G\u1EAFn mflowScreen("home") v\xE0o m\xE0n g\u1ED1c, khai b\xE1o m\u1ED7i m\xE0n m\u1ED9t file .mflow/screens/<id>.yaml.
  3. mflow validate --code, r\u1ED3i mflow capture home.`);
}
async function mockCmd(p, args, o) {
  const [sub = "list", set] = args;
  if (sub === "list") {
    const sets = listMocks(p);
    if (o.json) return console.log(JSON.stringify({ config: p.app.mock, sets }, null, 2));
    if (!p.app.mock) console.log("! Ch\u01B0a b\u1EADt app.mock trong screens.yaml: l\xFAc ch\u1EE5p app v\u1EABn g\u1ECDi API th\u1EADt.");
    if (!sets.length) return console.log("Ch\u01B0a c\xF3 b\u1ED9 mock n\xE0o. T\u1EA1o .mflow/mocks/base/*.json (xem mflow help) ho\u1EB7c mflow mock record base.");
    for (const s of sets) {
      const tag = s.set === p.app.mock?.base ? " (b\u1ED9 n\u1EC1n, lu\xF4n d\xF9ng)" : s.usedBy.length ? ` (subflow ${s.usedBy.join(", ")})` : " (ch\u01B0a subflow n\xE0o d\xF9ng)";
      console.log(`${s.set}${tag}`);
      for (const r of s.routes) console.log(`  ${r.method.padEnd(6)} ${r.path}${r.query ? `?${new URLSearchParams(r.query)}` : ""} \u2192 ${r.status}   ${r.file}`);
    }
    return;
  }
  if (sub !== "serve" && sub !== "record") throw new Error("D\xF9ng: mflow mock [list] | mock serve | mock record <b\u1ED9>");
  const m = p.app.mock ?? { port: 4010, base: "base", arg: "api" };
  if (sub === "record" && !set) throw new Error("C\u1EA7n t\xEAn b\u1ED9: mflow mock record <b\u1ED9>");
  const target = o.target ?? m.target;
  if (sub === "record" && !target) throw new Error("C\u1EA7n \u0111\u1ECBa ch\u1EC9 API th\u1EADt: app.mock.target trong screens.yaml ho\u1EB7c --target <url>.");
  const server = await startMockServer(p, { port: o.port ? Number(o.port) : m.port, target, passthrough: m.passthrough, log: (l) => console.log(l) });
  const devs = o.device ? [o.device] : p.app.platform === "android" ? detectDevices("android") : [];
  const { host, cleanup } = mockHost(p, server.port, devs.length ? devs : [null]);
  const key = sub === "record" ? `rec~${set}` : m.base;
  console.log(sub === "record" ? `\u25CF Ghi v\xE0o .mflow/mocks/${set}/ \u2014 chuy\u1EC3n ti\u1EBFp t\u1EDBi ${target}` : `Server mock \u0111ang ch\u1EA1y (b\u1ED9 \u0111\u1ECDc l\u1EA1i m\u1ED7i request, s\u1EEDa file l\xE0 c\xF3 t\xE1c d\u1EE5ng ngay).`);
  console.log(`  Cho app d\xF9ng \u0111\u1ECBa ch\u1EC9 API: ${server.url(host, key)}`);
  console.log(`  (launch argument "${m.arg}"${p.app.platform === "web" ? `, ho\u1EB7c m\u1EDF ${p.app.url ?? "trang"}?mflow=1&${m.arg}=${encodeURIComponent(server.url(host, key))}` : ""})`);
  if (sub === "serve") console.log(`  G\u1ED9p b\u1ED9: ${server.url(host, m.base)}+<b\u1ED9 kh\xE1c>`);
  console.log("Ctrl+C \u0111\u1EC3 d\u1EEBng.");
  await new Promise((resolve) => process.once("SIGINT", resolve));
  await server.close();
  cleanup();
  if (sub === "record") console.log(`
\u0110\xE3 ghi ${server.recorded.length} API v\xE0o .mflow/mocks/${set}/.`);
}
main(process.argv.slice(2)).catch((e) => {
  console.error(`\u2717 ${e.message}`);
  process.exitCode = 1;
});
