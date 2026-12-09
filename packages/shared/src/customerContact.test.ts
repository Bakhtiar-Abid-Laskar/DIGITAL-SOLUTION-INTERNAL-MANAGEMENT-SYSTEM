import {
  buildGoogleMapsWebUrl,
  buildMapsUrl,
  buildTelUrl,
  formatFieldOrFallback,
  resolveJobCustomerDetails,
} from './customerContact';

describe('customerContact helpers', () => {
  it('resolves explicit job customer fields and falls back to linked customer directory fields', () => {
    const resolved = resolveJobCustomerDetails({
      customer_name: '  Rahul Sharma  ',
      customer_contact: '',
      customer_email: 'null',
      customer_address: null,
      customer: {
        id: 'c1',
        name: 'Rahul Directory',
        phone: '+91 98765 43210',
        email: 'rahul@example.com',
        address: '  12 MG Road, Silchar 788001 ',
      },
    });

    expect(resolved).toEqual({
      name: 'Rahul Sharma',
      phone: '+91 98765 43210',
      email: 'rahul@example.com',
      address: '12 MG Road, Silchar 788001',
    });
  });

  it('prefers job-level address over directory address when provided', () => {
    const resolved = resolveJobCustomerDetails({
      customer_name: 'Anita',
      customer_contact: '9876500000',
      customer_address: 'Shop 4, Hospital Road',
      customer: {
        address: 'Old Address',
      },
    });

    expect(resolved.address).toBe('Shop 4, Hospital Road');
  });

  it('formats empty, whitespace, and literal "null" values as "Not provided"', () => {
    expect(formatFieldOrFallback(null)).toBe('Not provided');
    expect(formatFieldOrFallback(undefined)).toBe('Not provided');
    expect(formatFieldOrFallback('   ')).toBe('Not provided');
    expect(formatFieldOrFallback('null')).toBe('Not provided');
    expect(formatFieldOrFallback(' Silchar ')).toBe('Silchar');
  });

  it('builds sanitized tel: URLs and rejects too-short/invalid numbers', () => {
    expect(buildTelUrl('+91 98765-43210')).toBe('tel:+919876543210');
    expect(buildTelUrl('09876543210')).toBe('tel:09876543210');
    expect(buildTelUrl('123')).toBeNull();
    expect(buildTelUrl('')).toBeNull();
  });

  it('builds encoded Maps URLs for Android, iOS, and Web', () => {
    const addr = '12 MG Road, Near Clock Tower #4 & Wing B';
    const encoded = encodeURIComponent(addr);
    expect(buildMapsUrl(addr, 'android')).toBe(`geo:0,0?q=${encoded}`);
    expect(buildMapsUrl(addr, 'ios')).toBe(`maps:0,0?q=${encoded}`);
    expect(buildMapsUrl(addr, 'web')).toBe(`https://www.google.com/maps/search/?api=1&query=${encoded}`);
    expect(buildGoogleMapsWebUrl(addr)).toBe(`https://www.google.com/maps/search/?api=1&query=${encoded}`);
    expect(buildMapsUrl('   ', 'android')).toBeNull();
  });
});
