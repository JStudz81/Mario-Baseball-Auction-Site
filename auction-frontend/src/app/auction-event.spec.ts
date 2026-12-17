import { TestBed } from '@angular/core/testing';
import { AuctionEvent } from './auction-event';

describe('AuctionEvent', () => {
  let service: AuctionEvent;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuctionEvent);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
