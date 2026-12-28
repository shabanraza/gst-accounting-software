import { describe, expect, test } from 'vitest'

import { phonesForImei } from '#/features/inventory/imei.ts'

const known = [
  { itemId: 'vivo-128', imei1: '866212084441199', imei2: '866212099441192' },
  { itemId: 'vivo-128', imei1: '866212084441207', imei2: '' },
  { itemId: 'samsung', imei1: '356938035643809', imei2: '' },
]

describe('phonesForImei', () => {
  test('a model bought before is recognised by its first 8 digits', () => {
    expect(phonesForImei('866212081111111', known)).toEqual(['vivo-128'])
  })

  test('the second IMEI identifies the model too', () => {
    expect(phonesForImei('866212091111111', known)).toEqual(['vivo-128'])
  })

  test('versions sharing the digits are all offered', () => {
    const versions = [
      ...known,
      { itemId: 'vivo-256', imei1: '866212085555555' },
    ]
    expect(phonesForImei('866212081111111', versions)).toEqual([
      'vivo-128',
      'vivo-256',
    ])
  })

  test('a phone chosen on the bill settles which version it is', () => {
    const versions = [
      ...known,
      { itemId: 'vivo-256', imei1: '866212085555555' },
    ]
    expect(phonesForImei('866212081111111', versions, 'vivo-256')).toEqual([
      'vivo-256',
    ])
  })

  test('a new model goes to the phone chosen on the bill', () => {
    expect(phonesForImei('111111110000000', known, 'oppo')).toEqual(['oppo'])
    expect(phonesForImei('111111110000000', known)).toEqual([])
  })

  test('a phone chosen on the bill that disagrees is asked about', () => {
    expect(phonesForImei('356938031111111', known, 'vivo-128')).toEqual([
      'vivo-128',
      'samsung',
    ])
  })
})
