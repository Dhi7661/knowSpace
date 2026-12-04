import { describe, expect, it } from 'vitest';
import { normalizeS3EndpointAndRegion } from './storage';

describe('normalizeS3EndpointAndRegion', () => {
  it('adds https:// when missing and extracts Backblaze B2 region from endpoint', () => {
    expect(normalizeS3EndpointAndRegion('s3.us-west-004.backblazeb2.com/')).toEqual({
      endpoint: 'https://s3.us-west-004.backblazeb2.com',
      region: 'us-west-004',
    });

    expect(normalizeS3EndpointAndRegion('https://s3.eu-central-003.backblazeb2.com')).toEqual({
      endpoint: 'https://s3.eu-central-003.backblazeb2.com',
      region: 'eu-central-003',
    });
  });

  it('falls back to us-east-1 for non-B2 S3 endpoints', () => {
    expect(normalizeS3EndpointAndRegion('https://custom-s3.example.com')).toEqual({
      endpoint: 'https://custom-s3.example.com',
      region: 'us-east-1',
    });
  });
});
