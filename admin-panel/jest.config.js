const { createDefaultPreset } = require("ts-jest");

const tsJestTransformCfg = createDefaultPreset().transform;

/** @type {import("jest").Config} **/
module.exports = {
  testEnvironment: "node",
  transform: {
    ...tsJestTransformCfg,
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@repairshop/shared$": "<rootDir>/../packages/shared/index.ts",
    "^@repairshop/shared/(.*)$": "<rootDir>/../packages/shared/src/$1",
  },
  modulePathIgnorePatterns: [
    "<rootDir>/../RepairShopApp/src/lib/shared",
    "<rootDir>/RepairShopApp/src/lib/shared",
  ],
};