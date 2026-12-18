// Lets the example use the SDK from this repo (`file:..`) without picking up a
// second copy of react / react-native from the SDK's own node_modules.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sdkRoot = path.resolve(projectRoot, '..');
const escape = (p) => p.replace(/[/\\]/g, '[/\\\\]').replace(/\./g, '\\.');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [sdkRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
config.resolver.blockList = [new RegExp(`${escape(path.join(sdkRoot, 'node_modules'))}[/\\\\].*`)];

module.exports = config;
