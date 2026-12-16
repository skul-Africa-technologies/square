// runtime can't be in strict mode because a global variable is assign and maybe created.
/*
 * ATTENTION: An "eval-source-map" devtool has been used.
 * This devtool is neither made for production nor for readable output files.
 * It uses "eval()" calls to create a separate source file with attached SourceMaps in the browser devtools.
 * If you are trying to read the output file, select a different devtool (https://webpack.js.org/configuration/devtool/)
 * or disable the default devtool with "devtool: false".
 * If you are looking for production-ready output files, see mode: "production" (https://webpack.js.org/configuration/mode/).
 */
(self["webpackChunk_N_E"] = self["webpackChunk_N_E"] || []).push([["instrumentation"],{

/***/ "(instrument)/./instrumentation.ts":
/*!****************************!*\
  !*** ./instrumentation.ts ***!
  \****************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
eval("__webpack_require__.r(__webpack_exports__);\n/* harmony export */ __webpack_require__.d(__webpack_exports__, {\n/* harmony export */   register: () => (/* binding */ register)\n/* harmony export */ });\nasync function register() {\n    if (true) return;\n    const { startMemoryLogger } = await Promise.resolve(/*! import() */).then(__webpack_require__.bind(__webpack_require__, /*! ./lib/server/memory-log */ \"(instrument)/./lib/server/memory-log.ts\"));\n    startMemoryLogger();\n}\n//# sourceURL=[module]\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiKGluc3RydW1lbnQpLy4vaW5zdHJ1bWVudGF0aW9uLnRzIiwibWFwcGluZ3MiOiI7Ozs7QUFBTyxlQUFlQTtJQUNwQixJQUFJQyxJQUFxQyxFQUFFO0lBQzNDLE1BQU0sRUFBRUcsaUJBQWlCLEVBQUUsR0FBRyxNQUFNLDhKQUFpQztJQUNyRUE7QUFDRiIsInNvdXJjZXMiOlsiL2hvbWUvY29kZS1mbGV4L0Rlc2t0b3Avc3F1YXJlL2Zyb250ZW5kL2luc3RydW1lbnRhdGlvbi50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJleHBvcnQgYXN5bmMgZnVuY3Rpb24gcmVnaXN0ZXIoKTogUHJvbWlzZTx2b2lkPiB7XG4gIGlmIChwcm9jZXNzLmVudi5ORVhUX1JVTlRJTUUgIT09IFwibm9kZWpzXCIpIHJldHVybjtcbiAgY29uc3QgeyBzdGFydE1lbW9yeUxvZ2dlciB9ID0gYXdhaXQgaW1wb3J0KFwiLi9saWIvc2VydmVyL21lbW9yeS1sb2dcIik7XG4gIHN0YXJ0TWVtb3J5TG9nZ2VyKCk7XG59XG4iXSwibmFtZXMiOlsicmVnaXN0ZXIiLCJwcm9jZXNzIiwiZW52IiwiTkVYVF9SVU5USU1FIiwic3RhcnRNZW1vcnlMb2dnZXIiXSwiaWdub3JlTGlzdCI6W10sInNvdXJjZVJvb3QiOiIifQ==\n//# sourceURL=webpack-internal:///(instrument)/./instrumentation.ts\n");

/***/ }),

/***/ "(instrument)/./lib/server/memory-log.ts":
/*!**********************************!*\
  !*** ./lib/server/memory-log.ts ***!
  \**********************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

"use strict";
eval("__webpack_require__.r(__webpack_exports__);\n/* harmony export */ __webpack_require__.d(__webpack_exports__, {\n/* harmony export */   startMemoryLogger: () => (/* binding */ startMemoryLogger)\n/* harmony export */ });\n// Lightweight runtime memory log for the frontend server.\n// Writes one line to stdout on startup and then every 60 seconds.\n// Disable it with SQUARE_MEMORY_LOG=0. Contains no secrets or user data.\n// Uses the global `process` so webpack does not need a node: plugin.\nconst KEY = \"__squareMemoryLoggerStarted\";\nconst GLOBAL_REF = globalThis;\nfunction formatLine(label) {\n    const usage = process.memoryUsage();\n    const rssMb = Math.round(usage.rss / 1024 / 1024 * 10) / 10;\n    const heapMb = Math.round(usage.heapUsed / 1024 / 1024 * 10) / 10;\n    return `memory ${label} rssMb=${rssMb} heapUsedMb=${heapMb}`;\n}\nfunction startMemoryLogger() {\n    if (process.env.SQUARE_MEMORY_LOG === \"0\") return;\n    if (GLOBAL_REF[KEY]) return;\n    GLOBAL_REF[KEY] = true;\n    process.stdout.write(`${formatLine(\"startup\")}\\n`);\n    const timer = setInterval(()=>{\n        try {\n            process.stdout.write(`${formatLine(\"interval\")}\\n`);\n        } catch  {\n        // A logging error must never stop the server.\n        }\n    }, 60000);\n    // Do not keep the process alive only for this timer.\n    timer.unref?.();\n}\n//# sourceURL=[module]\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiKGluc3RydW1lbnQpLy4vbGliL3NlcnZlci9tZW1vcnktbG9nLnRzIiwibWFwcGluZ3MiOiI7Ozs7QUFBQSwwREFBMEQ7QUFDMUQsa0VBQWtFO0FBQ2xFLHlFQUF5RTtBQUN6RSxxRUFBcUU7QUFFckUsTUFBTUEsTUFBTTtBQUNaLE1BQU1DLGFBQWFDO0FBRW5CLFNBQVNDLFdBQVdDLEtBQWE7SUFDL0IsTUFBTUMsUUFBUUMsUUFBUUMsV0FBVztJQUNqQyxNQUFNQyxRQUFRQyxLQUFLQyxLQUFLLENBQUMsTUFBT0MsR0FBRyxHQUFHLE9BQU8sT0FBUSxNQUFNO0lBQzNELE1BQU1DLFNBQVNILEtBQUtDLEtBQUssQ0FBQyxNQUFPRyxRQUFRLEdBQUcsT0FBTyxPQUFRLE1BQU07SUFDakUsT0FBTyxDQUFDLE9BQU8sRUFBRVQsTUFBTSxPQUFPLEVBQUVJLE1BQU0sWUFBWSxFQUFFSSxRQUFRO0FBQzlEO0FBRU8sU0FBU0U7SUFDZCxJQUFJUixRQUFRUyxHQUFHLENBQUNDLGlCQUFpQixLQUFLLEtBQUs7SUFDM0MsSUFBSWYsVUFBVSxDQUFDRCxJQUFJLEVBQUU7SUFDckJDLFVBQVUsQ0FBQ0QsSUFBSSxHQUFHO0lBRWxCTSxRQUFRVyxNQUFNLENBQUNDLEtBQUssQ0FBQyxHQUFHZixXQUFXLFdBQVcsRUFBRSxDQUFDO0lBQ2pELE1BQU1nQixRQUFRQyxZQUFZO1FBQ3hCLElBQUk7WUFDRmQsUUFBUVcsTUFBTSxDQUFDQyxLQUFLLENBQUMsR0FBR2YsV0FBVyxZQUFZLEVBQUUsQ0FBQztRQUNwRCxFQUFFLE9BQU07UUFDTiw4Q0FBOEM7UUFDaEQ7SUFDRixHQUFHO0lBQ0gscURBQXFEO0lBQ3JEZ0IsTUFBTUUsS0FBSztBQUNiIiwic291cmNlcyI6WyIvaG9tZS9jb2RlLWZsZXgvRGVza3RvcC9zcXVhcmUvZnJvbnRlbmQvbGliL3NlcnZlci9tZW1vcnktbG9nLnRzIl0sInNvdXJjZXNDb250ZW50IjpbIi8vIExpZ2h0d2VpZ2h0IHJ1bnRpbWUgbWVtb3J5IGxvZyBmb3IgdGhlIGZyb250ZW5kIHNlcnZlci5cbi8vIFdyaXRlcyBvbmUgbGluZSB0byBzdGRvdXQgb24gc3RhcnR1cCBhbmQgdGhlbiBldmVyeSA2MCBzZWNvbmRzLlxuLy8gRGlzYWJsZSBpdCB3aXRoIFNRVUFSRV9NRU1PUllfTE9HPTAuIENvbnRhaW5zIG5vIHNlY3JldHMgb3IgdXNlciBkYXRhLlxuLy8gVXNlcyB0aGUgZ2xvYmFsIGBwcm9jZXNzYCBzbyB3ZWJwYWNrIGRvZXMgbm90IG5lZWQgYSBub2RlOiBwbHVnaW4uXG5cbmNvbnN0IEtFWSA9IFwiX19zcXVhcmVNZW1vcnlMb2dnZXJTdGFydGVkXCI7XG5jb25zdCBHTE9CQUxfUkVGID0gZ2xvYmFsVGhpcyBhcyB0eXBlb2YgZ2xvYmFsVGhpcyAmIFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuXG5mdW5jdGlvbiBmb3JtYXRMaW5lKGxhYmVsOiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCB1c2FnZSA9IHByb2Nlc3MubWVtb3J5VXNhZ2UoKTtcbiAgY29uc3QgcnNzTWIgPSBNYXRoLnJvdW5kKCh1c2FnZS5yc3MgLyAxMDI0IC8gMTAyNCkgKiAxMCkgLyAxMDtcbiAgY29uc3QgaGVhcE1iID0gTWF0aC5yb3VuZCgodXNhZ2UuaGVhcFVzZWQgLyAxMDI0IC8gMTAyNCkgKiAxMCkgLyAxMDtcbiAgcmV0dXJuIGBtZW1vcnkgJHtsYWJlbH0gcnNzTWI9JHtyc3NNYn0gaGVhcFVzZWRNYj0ke2hlYXBNYn1gO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gc3RhcnRNZW1vcnlMb2dnZXIoKTogdm9pZCB7XG4gIGlmIChwcm9jZXNzLmVudi5TUVVBUkVfTUVNT1JZX0xPRyA9PT0gXCIwXCIpIHJldHVybjtcbiAgaWYgKEdMT0JBTF9SRUZbS0VZXSkgcmV0dXJuO1xuICBHTE9CQUxfUkVGW0tFWV0gPSB0cnVlO1xuXG4gIHByb2Nlc3Muc3Rkb3V0LndyaXRlKGAke2Zvcm1hdExpbmUoXCJzdGFydHVwXCIpfVxcbmApO1xuICBjb25zdCB0aW1lciA9IHNldEludGVydmFsKCgpID0+IHtcbiAgICB0cnkge1xuICAgICAgcHJvY2Vzcy5zdGRvdXQud3JpdGUoYCR7Zm9ybWF0TGluZShcImludGVydmFsXCIpfVxcbmApO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gQSBsb2dnaW5nIGVycm9yIG11c3QgbmV2ZXIgc3RvcCB0aGUgc2VydmVyLlxuICAgIH1cbiAgfSwgNjBfMDAwKTtcbiAgLy8gRG8gbm90IGtlZXAgdGhlIHByb2Nlc3MgYWxpdmUgb25seSBmb3IgdGhpcyB0aW1lci5cbiAgdGltZXIudW5yZWY/LigpO1xufVxuIl0sIm5hbWVzIjpbIktFWSIsIkdMT0JBTF9SRUYiLCJnbG9iYWxUaGlzIiwiZm9ybWF0TGluZSIsImxhYmVsIiwidXNhZ2UiLCJwcm9jZXNzIiwibWVtb3J5VXNhZ2UiLCJyc3NNYiIsIk1hdGgiLCJyb3VuZCIsInJzcyIsImhlYXBNYiIsImhlYXBVc2VkIiwic3RhcnRNZW1vcnlMb2dnZXIiLCJlbnYiLCJTUVVBUkVfTUVNT1JZX0xPRyIsInN0ZG91dCIsIndyaXRlIiwidGltZXIiLCJzZXRJbnRlcnZhbCIsInVucmVmIl0sImlnbm9yZUxpc3QiOltdLCJzb3VyY2VSb290IjoiIn0=\n//# sourceURL=webpack-internal:///(instrument)/./lib/server/memory-log.ts\n");

/***/ })

},
/******/ __webpack_require__ => { // webpackRuntimeModules
/******/ var __webpack_exec__ = (moduleId) => (__webpack_require__(__webpack_require__.s = moduleId))
/******/ var __webpack_exports__ = (__webpack_exec__("(instrument)/./instrumentation.ts"));
/******/ (_ENTRIES = typeof _ENTRIES === "undefined" ? {} : _ENTRIES).middleware_instrumentation = __webpack_exports__;
/******/ }
]);