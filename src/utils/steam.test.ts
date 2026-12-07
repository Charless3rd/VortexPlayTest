import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_GAMES,
  buildCloudServiceUrl,
  buildSteamRunUri,
  filterGames,
  formatPairingCodeDisplay,
  formatPlaytime,
  getPresetById,
  isValidMacAddress,
  isValidPairingCode,
  mapSteamGenresToLocal,
  normalizeMacAddress,
  normalizePairingCode,
  validateEmbedUrl,
  validateSteamIdentifier,
} from './steam';

test('formatPlaytime formats minutes and hours in Brazilian Portuguese format', () => {
  assert.equal(formatPlaytime(0), '0 min');
  assert.equal(formatPlaytime(45), '45 min');
  assert.equal(formatPlaytime(90), '1,5 h');
  assert.equal(formatPlaytime(2550), '42,5 h');
});

test('pairing code normalization, formatting, and validation', () => {
  assert.equal(normalizePairingCode('ab-9 2kx!'), 'AB92KX');
  assert.equal(formatPairingCodeDisplay('K9X42M'), 'K9X-42M');
  assert.equal(isValidPairingCode('k9x-42m'), true);
  assert.equal(isValidPairingCode('K9X42'), false);
});

test('validateSteamIdentifier accepts SteamID64, vanity names, and Steam profile URLs', () => {
  assert.equal(validateSteamIdentifier('').valid, false);
  assert.equal(validateSteamIdentifier('76561198012345678').valid, true);
  assert.equal(validateSteamIdentifier('gabe_newell').valid, true);
  assert.equal(validateSteamIdentifier('https://steamcommunity.com/id/gabelogannewell').valid, true);
  assert.equal(validateSteamIdentifier('https://steamcommunity.com/profiles/76561198012345678').valid, true);
  assert.equal(validateSteamIdentifier('https://evil.example.com/id/test').valid, false);
});

test('filterGames filters by text query, genre, and controller support', () => {
  const bySearch = filterGames(STARTER_GAMES, 'Mecha', 'Todos');
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].name, 'Iron Vanguard: Mecha Frame');

  const byGenre = filterGames(STARTER_GAMES, '', 'Corrida');
  assert.equal(byGenre.length, 1);
  assert.equal(byGenre[0].appId, 1551360);

  const byController = filterGames(STARTER_GAMES, '', 'Todos', true);
  assert.equal(byController.length, 4);
});

test('mapSteamGenresToLocal and buildSteamRunUri return valid values', () => {
  assert.equal(mapSteamGenresToLocal(['Simulação', 'Corrida']), 'Corrida');
  assert.equal(mapSteamGenresToLocal(['Strategy', 'Sci-Fi']), 'Estratégia');
  assert.equal(mapSteamGenresToLocal(['Action']), 'Ação');
  assert.equal(buildSteamRunUri(367520), 'steam://rungameid/367520');
  assert.equal(getPresetById('1080p60').maxBitrateMbps, 20);
});

test('buildCloudServiceUrl and MAC address validation work correctly', () => {
  assert.equal(
    buildCloudServiceUrl('geforcenow', 'Elden Ring'),
    'https://play.geforcenow.com/mall/#/layout/games?search=Elden%20Ring'
  );
  assert.equal(
    buildCloudServiceUrl('boosteroid', 'CS2'),
    'https://cloud.boosteroid.com/application?search=CS2'
  );
  assert.equal(normalizeMacAddress('aa-bb-cc-11-22-33'), 'AA:BB:CC:11:22:33');
  assert.equal(isValidMacAddress('aa:bb:cc:11:22:33'), true);
  assert.equal(isValidMacAddress('aa:bb:cc'), false);
});

test('validateEmbedUrl rejects empty or javascript URLs and accepts https URLs', () => {
  assert.equal(validateEmbedUrl('').valid, false);
  assert.equal(validateEmbedUrl('javascript:alert(1)').valid, false);
  assert.equal(validateEmbedUrl('https://meu-jogo.onrender.com').valid, true);
});
