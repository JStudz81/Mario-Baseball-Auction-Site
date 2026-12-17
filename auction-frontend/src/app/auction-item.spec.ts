import { TestBed } from '@angular/core/testing';
import { AuctionItem } from './auction-item';

describe('AuctionItem', () => {
  let service: AuctionItem;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuctionItem);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
